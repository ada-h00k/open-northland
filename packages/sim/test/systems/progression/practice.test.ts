import { describe, expect, it } from 'vitest';
import {
  JobAssignment,
  Owner,
  ProductionBonus,
  Settler,
  SettlerProgress,
  Stockpile,
  TrainingOrder,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { exportSaveGame, restoreSimulation, Simulation } from '../../../src/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  experienceBonusTenths,
  experiencePaysIn,
  experiencePercent,
  experiencePercentWithPractice,
  isPractisableTrade,
  jobExperiencePercent,
  OUTPUT_TENTHS_PER_UNIT,
  PRACTICE_CAP_PCT,
  PRACTICE_COOLDOWN_TICKS,
  PRACTICE_POINTS_TO_MASTERY,
  PRACTICE_SESSION_PCT,
  practiceCapPoints,
  practiceCoolingUntil,
  practiceRefusal,
  practiceSessionEnd,
  practiceSessionGain,
  productionSystem,
} from '../../../src/systems/index.js';
import { practiseTrade } from '../../../src/systems/orders/education.js';
import { settlerIdentity } from '../../../src/systems/readviews/index.js';
import { harvestStrokesPerUnit } from '../../../src/systems/settlers/atomics/effects/goods/harvest.js';
import { planTraining, serveDrillRepetition } from '../../../src/systems/settlers/drives/training.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { ctxOf, nextTickCtxOf } from '../../fixtures/context.js';
import { plannerContextAt } from '../../fixtures/planner.js';
import {
  CARPENTER,
  EXERCISE_POINTS,
  EXERCISE_TICKS,
  HUNTER,
  PLAIN_TRIBE,
  PRACTICE_TRIBE,
  placeSchool,
  practiceContent,
  SCHOOL,
  WOODCUTTER,
} from '../../fixtures/practice.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import { CYCLE_TICKS, PLANK, sawmill, WOOD } from '../economy/production/system/support.js';

const PLAYER = 0;
const SCHOOL_AT = { x: 4, y: 4 };
const STANDARD_PACE = 1;
const WOOD_GOOD = 1;
/** The fixture carpenter's one track. */
const CARPENTER_TRACK = 3;
const FULL_PCT = 100;
/** The most a nation's trait lets a trade read. */
const RAISED_MAX_PCT = 125;

/** The least raw work XP that reads `pct` on the curve. */
function xpReading(pct: number): number {
  let xp = 0;
  while (experiencePercent(xp) < pct) xp++;
  return xp;
}

function practiceSim(content = practiceContent()): Simulation {
  return new Simulation({ seed: 5, content, map: grassCellMap(12, 12) });
}

function pupilOf(sim: Simulation, jobType: number, tribe = PRACTICE_TRIBE): Entity {
  const e = settlerAt(sim, { jobType, tribe });
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

function practise(sim: Simulation, pupil: Entity, house: Entity): void {
  practiseTrade(sim.world, ctxOf(sim), { kind: 'practiseTrade', entity: pupil, house });
}

function setPractice(sim: Simulation, e: Entity, jobType: number, points: number): void {
  const progress = sim.world.mut(e, SettlerProgress);
  progress.practice ??= new Map();
  progress.practice.set(jobType, points);
}

describe('trade practice at a practice house', () => {
  it('banks one session per order, keeps the trade and the workplace, and unlocks nothing', () => {
    const sim = practiceSim();
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const pupil = pupilOf(sim, CARPENTER);
    const workplace = sim.world.create();
    sim.world.add(pupil, JobAssignment, { workplace });
    practise(sim, pupil, school);
    const session = practiceSessionEnd(0, STANDARD_PACE);
    expect(sim.world.get(pupil, TrainingOrder)).toMatchObject({
      lesson: { kind: 'practice', typeId: CARPENTER, untilPoints: session },
      drillTicksLeft: (session / EXERCISE_POINTS) * EXERCISE_TICKS,
    });

    const at = (tick: number) => ({ ...ctxOf(sim), tick });
    serveDrillRepetition(sim.world, at(1), pupil, EXERCISE_TICKS);
    expect(sim.world.get(pupil, SettlerProgress).practice?.get(CARPENTER)).toBe(EXERCISE_POINTS);
    setPractice(sim, pupil, CARPENTER, session - EXERCISE_POINTS);
    const lastRepetition = 2;
    serveDrillRepetition(sim.world, at(lastRepetition), pupil, EXERCISE_TICKS);
    expect(sim.world.get(pupil, SettlerProgress)).toMatchObject({
      practice: new Map([[CARPENTER, session]]),
      practiceReadyAt: lastRepetition + PRACTICE_COOLDOWN_TICKS,
    });
    expect(sim.world.get(pupil, TrainingOrder).drillTicksLeft).toBeLessThanOrEqual(0);

    const restored = restoreSimulation(exportSaveGame(sim), {
      content: sim.content,
      map: grassCellMap(12, 12),
    });
    expect(restored.world.get(pupil, SettlerProgress)).toEqual(sim.world.get(pupil, SettlerProgress));
    expect(restored.world.get(pupil, TrainingOrder).lesson).toEqual(
      sim.world.get(pupil, TrainingOrder).lesson,
    );
    const terrain = restored.terrain;
    if (terrain === undefined) throw new Error('missing terrain');
    const { pass, plan } = plannerContextAt(restored, pupil, terrain.nodeAt(2, 2));
    planTraining(
      plan,
      settlerIdentity(restored.world, restored.content, pupil),
      pass.spacing,
      pass.idle,
      undefined,
    );
    expect(restored.world.has(pupil, TrainingOrder)).toBe(false);
    expect(restored.world.get(pupil, Settler).jobType).toBe(CARPENTER);
    expect(restored.world.get(pupil, JobAssignment).workplace).toBe(workplace);
    expect(restored.events.current().some((event) => event.kind === 'settlerTrained')).toBe(false);
    const progress = restored.world.get(pupil, SettlerProgress);
    expect(progress.practice?.get(CARPENTER)).toBe(session);
    // The unlock gates read the tracks alone, which practice never writes.
    expect(progress.experience.size).toBe(0);
  });

  it('waits out the cooldown between sessions and stops at the cap', () => {
    const sim = practiceSim();
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const pupil = pupilOf(sim, CARPENTER);
    const cap = practiceCapPoints(STANDARD_PACE);
    setPractice(sim, pupil, CARPENTER, cap - EXERCISE_POINTS);
    const ready = PRACTICE_COOLDOWN_TICKS;
    sim.world.mut(pupil, SettlerProgress).practiceReadyAt = ready;
    const order = (tick: number) =>
      practiseTrade(
        sim.world,
        { ...ctxOf(sim), tick },
        { kind: 'practiseTrade', entity: pupil, house: school },
      );

    order(ready - 1);
    expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
    expect(practiceCoolingUntil(sim.world.get(pupil, SettlerProgress), ready - 1)).toBe(ready);
    order(ready);
    // The session ends at the cap, short of its usual size.
    expect(sim.world.get(pupil, TrainingOrder).lesson).toEqual({
      kind: 'practice',
      typeId: CARPENTER,
      untilPoints: cap,
    });
    sim.world.remove(pupil, TrainingOrder);
    setPractice(sim, pupil, CARPENTER, cap);
    order(ready);
    expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
  });

  it('is refused to a tribe without the practice house and to a trade practice buys nothing in', () => {
    const sim = practiceSim();
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const outsider = pupilOf(sim, CARPENTER, PLAIN_TRIBE);
    const hunter = pupilOf(sim, HUNTER);
    practise(sim, outsider, school);
    practise(sim, hunter, school);
    expect(sim.world.has(outsider, TrainingOrder)).toBe(false);
    expect(sim.world.has(hunter, TrainingOrder)).toBe(false);
  });

  it('refuses a trade whose exercise earns no points as a trade the school cannot raise', () => {
    const content = practiceContent(0);
    const settler = { tribe: PRACTICE_TRIBE, jobType: CARPENTER };
    expect(practiceRefusal(content, settler, {}, SCHOOL, STANDARD_PACE, 0)).toBe('trade');
  });
});

describe('a trade already mastered by work', () => {
  const tracksOf = (sim: Simulation) => {
    const [first, second] = sim.content.jobExperience.filter((track) => track.jobType === WOODCUTTER);
    if (first === undefined || second === undefined) throw new Error('the woodcutter needs two tracks');
    return [first.typeId, second.typeId] as const;
  };
  const worked = (sim: Simulation, xp: ReadonlyMap<number, number>): boolean => {
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const pupil = pupilOf(sim, WOODCUTTER);
    sim.world.mut(pupil, SettlerProgress).skill = new Map(xp);
    practise(sim, pupil, school);
    return sim.world.has(pupil, TrainingOrder);
  };
  const full = EXPERIENCE_MASTERY_XP;

  it('is refused once every track he worked in reads full, and only then', () => {
    const sim = practiceSim();
    const [first, second] = tracksOf(sim);
    // No work XP in the trade: no master, however the curve reads.
    expect(worked(sim, new Map())).toBe(true);
    // One track full and another short of it: the school still has something to give.
    expect(
      worked(
        sim,
        new Map([
          [first, full],
          [second, full - 1],
        ]),
      ),
    ).toBe(true);
    // Every track he has worked full: refused, though products he never made could still gain.
    expect(worked(sim, new Map([[first, full]]))).toBe(false);
    // Short by work, but full with the practice he already holds on top.
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const pupil = pupilOf(sim, WOODCUTTER);
    sim.world.mut(pupil, SettlerProgress).skill = new Map([[first, xpReading(FULL_PCT - 1)]]);
    setPractice(sim, pupil, WOODCUTTER, practiceSessionEnd(0, STANDARD_PACE));
    practise(sim, pupil, school);
    expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
  });

  it('has room up to the most his nation reads for the trade', () => {
    const workPct = FULL_PCT - PRACTICE_SESSION_PCT;
    const accepted = (sim: Simulation): boolean => {
      const school = placeSchool(sim, PLAYER, SCHOOL_AT);
      const pupil = pupilOf(sim, WOODCUTTER);
      const [first] = tracksOf(sim);
      sim.world.mut(pupil, SettlerProgress).skill = new Map([[first, xpReading(workPct)]]);
      setPractice(sim, pupil, WOODCUTTER, practiceSessionEnd(0, STANDARD_PACE));
      practise(sim, pupil, school);
      return sim.world.has(pupil, TrainingOrder);
    };
    expect(accepted(practiceSim())).toBe(false);
    const raised = withNationTraits(practiceContent(), PRACTICE_TRIBE, {
      experienceMaxPct: { [WOODCUTTER]: RAISED_MAX_PCT },
    });
    expect(accepted(practiceSim(raised))).toBe(true);
  });
});

describe('a session gain', () => {
  const content = practiceContent();
  const [track] = content.jobExperience.filter((t) => t.jobType === CARPENTER);
  if (track === undefined) throw new Error('the carpenter needs a track');
  const gain = (workPct: number, practicePoints: number): number =>
    practiceSessionGain(
      content,
      PRACTICE_TRIBE,
      CARPENTER,
      {
        skill: new Map(workPct > 0 ? [[track.typeId, xpReading(workPct)]] : []),
        practice: new Map([[CARPENTER, practicePoints]]),
      },
      STANDARD_PACE,
    );

  it('is a full session for a novice, what the cap leaves, then what work leaves below 100 %', () => {
    expect(gain(0, 0)).toBe(PRACTICE_SESSION_PCT);
    const practisedPct = 60;
    expect(gain(0, (practisedPct * PRACTICE_POINTS_TO_MASTERY) / FULL_PCT)).toBe(
      PRACTICE_CAP_PCT - practisedPct,
    );
    const workPct = 90;
    expect(gain(workPct, 0)).toBe(FULL_PCT - workPct);
  });
});

describe('practice in the work-efficiency experience', () => {
  it('adds its percentage points on top of what work reads, up to 100 %', () => {
    const workPct = 80;
    const xp = xpReading(workPct);
    expect(experiencePercentWithPractice(xp, PRACTICE_SESSION_PCT - 10)).toBe(
      workPct + PRACTICE_SESSION_PCT - 10,
    );
    expect(experiencePercentWithPractice(xp, PRACTICE_SESSION_PCT)).toBe(FULL_PCT);
    expect(experiencePercentWithPractice(0, PRACTICE_CAP_PCT)).toBe(PRACTICE_CAP_PCT);
  });

  it('raises every method of the trade it drills, and that trade alone', () => {
    const sim = practiceSim();
    const carpenter = pupilOf(sim, CARPENTER);
    setPractice(sim, carpenter, CARPENTER, practiceCapPoints(STANDARD_PACE));
    setPractice(sim, carpenter, WOODCUTTER, practiceCapPoints(STANDARD_PACE));
    const ctx = ctxOf(sim);
    expect(jobExperiencePercent(sim.world, ctx, carpenter, PLANK)).toBe(
      experiencePercentWithPractice(0, PRACTICE_CAP_PCT),
    );
    expect(jobExperiencePercent(sim.world, ctx, carpenter, null)).toBeGreaterThanOrEqual(PRACTICE_CAP_PCT);
    const fresh = pupilOf(sim, CARPENTER);
    expect(jobExperiencePercent(sim.world, ctx, fresh, PLANK)).toBe(0);
  });

  it('adds workshop output and cuts a gatherer strokes', () => {
    const sim = new Simulation({ seed: 1, content: practiceContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setPractice(sim, worker, CARPENTER, practiceCapPoints(STANDARD_PACE));
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    const batchXp = sim.world.get(worker, SettlerProgress).skill?.get(CARPENTER_TRACK);
    if (batchXp === undefined) throw new Error('the batch taught nothing');
    const tenths = experienceBonusTenths(experiencePercentWithPractice(batchXp, PRACTICE_CAP_PCT));
    expect(tenths).toBeGreaterThan(OUTPUT_TENTHS_PER_UNIT);
    // The base plank, plus each whole unit the bonus tenths add up to; the rest stays banked.
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(
      1 + Math.trunc(tenths / OUTPUT_TENTHS_PER_UNIT),
    );
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(tenths % OUTPUT_TENTHS_PER_UNIT);

    const cutter = pupilOf(sim, WOODCUTTER);
    const novice = harvestStrokesPerUnit(sim.world, ctxOf(sim), cutter, WOOD_GOOD);
    setPractice(sim, cutter, WOODCUTTER, practiceCapPoints(STANDARD_PACE));
    expect(harvestStrokesPerUnit(sim.world, ctxOf(sim), cutter, WOOD_GOOD)).toBeLessThan(novice);
  });
});

describe('experiencePaysIn', () => {
  it("pays a priest only in a nation with a house he crafts in, and never opens the school's practice", () => {
    const base = practiceContent();
    const mills = base.buildings.flatMap((b) =>
      b.workers.some((post) => post.jobType === CARPENTER) ? [b.typeId] : [],
    );
    const housesOf = (house: number[]) => ({ house, job: [], good: [] });
    const content = {
      ...base,
      jobs: base.jobs.map((job) => (job.typeId === CARPENTER ? { ...job, id: 'priest' } : job)),
      tribes: base.tribes.map((tribe) => {
        if (tribe.typeId === PRACTICE_TRIBE) return { ...tribe, permissions: housesOf(mills) };
        return tribe.typeId === PLAIN_TRIBE ? { ...tribe, permissions: housesOf([]) } : tribe;
      }),
    };
    expect(experiencePaysIn(content, CARPENTER, PRACTICE_TRIBE)).toBe(true);
    expect(experiencePaysIn(content, CARPENTER, PLAIN_TRIBE)).toBe(false);
    expect(experiencePaysIn(content, CARPENTER)).toBe(false);
    expect(isPractisableTrade(content, CARPENTER)).toBe(false);
    expect(isPractisableTrade(base, CARPENTER)).toBe(true);
  });
});
