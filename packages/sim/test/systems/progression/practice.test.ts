import { describe, expect, it } from 'vitest';
import {
  AssistantPractisesTrades,
  JobAssignment,
  learningSlowdownFactor,
  OrderQueue,
  Owner,
  Resting,
  Settler,
  SettlerProgress,
  setPlayerPlacementTribes,
  TrainingOrder,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { exportSaveGame, restoreSimulation, Simulation } from '../../../src/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  experiencePaysIn,
  hasPractised,
  PRACTICE_COURSE_TICKS,
  PRACTICE_GAIN_PCT,
  practiceRefusal,
} from '../../../src/systems/index.js';
import { setAssistantSwitch } from '../../../src/systems/orders/assistant.js';
import { practiseTrade } from '../../../src/systems/orders/education.js';
import { grantWorkExperience } from '../../../src/systems/progression/experience.js';
import { settlerIdentity } from '../../../src/systems/readviews/index.js';
import { planTraining, serveDrillRepetition } from '../../../src/systems/settlers/drives/training.js';
import { ctxOf } from '../../fixtures/context.js';
import { plannerContextAt } from '../../fixtures/planner.js';
import {
  CARPENTER,
  EXERCISE_TICKS,
  PLAIN_TRIBE,
  PRACTICE_TRIBE,
  placeSchool,
  practiceContent,
  SCHOOL,
  WOODCUTTER,
} from '../../fixtures/practice.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import { PLANK } from '../economy/production/system/support.js';

const PLAYER = 0;
const SCHOOL_AT = { x: 4, y: 4 };
const PERCENT = 100;
/** The fixture carpenter's one track. */
const CARPENTER_TRACK = 3;

function practiceSim(): Simulation {
  const sim = new Simulation({ seed: 5, content: practiceContent(), map: grassCellMap(12, 12) });
  setPlayerPlacementTribes(sim.world, sim.content, PLAYER, [PRACTICE_TRIBE]);
  return sim;
}

function pupilOf(sim: Simulation, jobType: number, tribe = PRACTICE_TRIBE): Entity {
  const e = settlerAt(sim, { jobType, tribe });
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

function practise(sim: Simulation, pupil: Entity, house: Entity): void {
  practiseTrade(sim.world, ctxOf(sim), { kind: 'practiseTrade', entity: pupil, house });
}

/** One planner step of the pupil's errand, his term already served. */
function settle(sim: Simulation, pupil: Entity): void {
  const { terrain } = sim;
  if (terrain === undefined) throw new Error('missing terrain');
  sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
  const { pass, plan } = plannerContextAt(sim, pupil, terrain.nodeAt(2, 2));
  planTraining(plan, settlerIdentity(sim.world, sim.content, pupil), pass.spacing, pass.idle, undefined);
}

describe('the practice course', () => {
  it('is served once, survives a save, and leaves the trade, the workplace and the unlock counts alone', () => {
    const sim = practiceSim();
    const school = placeSchool(sim, PLAYER, SCHOOL_AT);
    const pupil = pupilOf(sim, CARPENTER);
    const workplace = sim.world.create();
    sim.world.add(pupil, JobAssignment, { workplace });
    practise(sim, pupil, school);
    expect(sim.world.get(pupil, TrainingOrder)).toMatchObject({
      lesson: { kind: 'practice', typeId: CARPENTER },
      drillTicksLeft: PRACTICE_COURSE_TICKS * learningSlowdownFactor(sim.world),
    });
    serveDrillRepetition(sim.world, pupil, EXERCISE_TICKS);
    expect(hasPractised(sim.world.get(pupil, SettlerProgress), CARPENTER)).toBe(false);

    const map = grassCellMap(12, 12);
    const restored = restoreSimulation(exportSaveGame(sim), { content: sim.content, map });
    expect(restored.world.get(pupil, TrainingOrder)).toEqual(sim.world.get(pupil, TrainingOrder));
    settle(restored, pupil);
    expect(restored.world.has(pupil, TrainingOrder)).toBe(false);
    expect(restored.world.get(pupil, Settler).jobType).toBe(CARPENTER);
    expect(restored.world.get(pupil, JobAssignment).workplace).toBe(workplace);
    expect(restored.world.get(pupil, SettlerProgress)).toMatchObject({
      practised: [CARPENTER],
      experience: new Map(),
    });

    const again = restoreSimulation(exportSaveGame(restored), { content: sim.content, map });
    expect(again.world.get(pupil, SettlerProgress)).toEqual(restored.world.get(pupil, SettlerProgress));
    practise(restored, pupil, school);
    expect(restored.world.has(pupil, TrainingOrder)).toBe(false);
  });

  it('keeps a graduate in his seat for it when the assistant sends people, and only then', () => {
    const lessonAfterCourse = (assistant: boolean, walkQueued = false) => {
      const sim = practiceSim();
      setAssistantSwitch(sim.world, AssistantPractisesTrades, PLAYER, assistant);
      const school = placeSchool(sim, PLAYER, SCHOOL_AT);
      const pupil = pupilOf(sim, WOODCUTTER);
      const enrolled = 7;
      sim.world.add(pupil, TrainingOrder, {
        house: school,
        drillTicksLeft: 0,
        lesson: { kind: 'job', typeId: CARPENTER },
        enrolled,
        seated: true,
      });
      const walk = { kind: 'moveUnit', entity: pupil, x: 1, y: 1 } as const;
      if (walkQueued) sim.world.add(pupil, OrderQueue, { orders: [walk], owner: PLAYER });
      settle(sim, pupil);
      expect(sim.world.get(pupil, Settler).jobType).toBe(CARPENTER);
      // He leaves the house only when he leaves the school.
      expect(sim.world.tryGet(pupil, Resting)?.at).toBe(
        sim.world.has(pupil, TrainingOrder) ? school : undefined,
      );
      expect(hasPractised(sim.world.get(pupil, SettlerProgress), CARPENTER)).toBe(false);
      return sim.world.tryGet(pupil, TrainingOrder);
    };
    expect(lessonAfterCourse(false)).toBeUndefined();
    expect(lessonAfterCourse(true, true)).toBeUndefined();
    expect(lessonAfterCourse(true)).toMatchObject({
      lesson: { kind: 'practice', typeId: CARPENTER },
      drillTicksLeft: PRACTICE_COURSE_TICKS,
      enrolled: 7,
      seated: true,
    });
  });
});

describe('practiceRefusal', () => {
  const content = practiceContent();
  const refusal = (jobType: number, progress = {}, tribe = PRACTICE_TRIBE) =>
    practiceRefusal(content, { tribe, jobType }, progress, SCHOOL);

  it('names a foreign house, a trade already practised and one with nothing left to learn', () => {
    expect(refusal(CARPENTER)).toBeUndefined();
    expect(refusal(CARPENTER, {}, PLAIN_TRIBE)).toBe('house');
    expect(refusal(CARPENTER, { practised: [CARPENTER] })).toBe('practised');
    expect(refusal(CARPENTER, { practised: [WOODCUTTER] })).toBeUndefined();
  });

  it('calls a trade mastered once every track he worked in is full', () => {
    const [first, second] = content.jobExperience.filter((track) => track.jobType === WOODCUTTER);
    if (first === undefined || second === undefined) throw new Error('the woodcutter needs two tracks');
    const full = EXPERIENCE_MASTERY_XP;
    expect(refusal(WOODCUTTER, { skill: new Map([[first.typeId, full]]) })).toBe('mastered');
    const short = new Map([
      [first.typeId, full],
      [second.typeId, full - 1],
    ]);
    expect(refusal(WOODCUTTER, { skill: short })).toBeUndefined();
  });
});

describe('a work after the practice course', () => {
  /** What one plank teaches a carpenter: his skill and his count toward unlocks. */
  const taught = (practised: number[]) => {
    const sim = practiceSim();
    const e = pupilOf(sim, CARPENTER);
    sim.world.mut(e, SettlerProgress).practised = practised;
    grantWorkExperience(sim.world, ctxOf(sim), e, PLANK, 1);
    const { skill, experience } = sim.world.get(e, SettlerProgress);
    return { skill: skill?.get(CARPENTER_TRACK) ?? 0, count: experience.get(CARPENTER_TRACK) ?? 0 };
  };

  it('teaches more skill in that trade alone, and counts toward unlocks as anyone’s', () => {
    const plain = taught([]);
    expect(plain.skill).toBeGreaterThan(0);
    expect(plain.count).toBeGreaterThan(0);
    const factor = (PERCENT + PRACTICE_GAIN_PCT) / PERCENT;
    expect(taught([CARPENTER])).toEqual({ skill: plain.skill * factor, count: plain.count });
    expect(taught([WOODCUTTER])).toEqual(plain);
  });
});

describe('experiencePaysIn', () => {
  it("counts a priest's and a carrier's experience as a craftsman's", () => {
    const base = practiceContent();
    const as = (id: string) => ({
      ...base,
      jobs: base.jobs.map((job) => (job.typeId === CARPENTER ? { ...job, id } : job)),
    });
    for (const id of ['carpenter', 'priest', 'carrier', 'scout', 'hunter', 'trader'])
      expect(experiencePaysIn(as(id), CARPENTER)).toBe(true);
  });
});
