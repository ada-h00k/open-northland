import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  Carrying,
  Equipment,
  Felling,
  Position,
  Resource,
  removeCurrentAtomic,
  SettlerProgress,
  setMissionBehaviour,
} from '../../../../src/components/index.js';
import { fx, Simulation } from '../../../../src/index.js';
import {
  anchorOnlyFootprint,
  atomicSystem,
  CARRIED_UNIT_WORK_TICKS,
  EXPERIENCE_MASTERY_XP,
  experiencePercent,
  grantPartialWork,
  grantProfessionExperience,
  grantWorkExperience,
  PRACTICE_POINTS_TO_MASTERY,
  stampResourceFootprintData,
  WHOLE_WORK,
} from '../../../../src/systems/index.js';
import { atomicDuration } from '../../../../src/systems/readviews/animations.js';
import { settlerIdentity } from '../../../../src/systems/readviews/index.js';
import { carryParchment, withParchment } from '../../../fixtures/content/parchment.js';
import { testContent } from '../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../fixtures/context.js';
import { setTrackXp } from '../../../fixtures/skill.js';
import { settleStrokeCadence } from '../../../fixtures/strokes.js';
import { ctxOf, GENERAL_TRACK, makeSettler, WOOD, WOOD_TRACK, WOODCUTTER } from './support.js';

describe('grantWorkExperience - accrual on a completed work atomic', () => {
  it('trains the good-specific track alone, leaving the general one', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    expect(sim.world.get(e, SettlerProgress).experience.get(WOOD_TRACK)).toBe(10); // specific factor 10
    expect(sim.world.get(e, SettlerProgress).experience.size).toBe(1);
  });

  it('falls back to the general track when the good has no specific track', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    grantWorkExperience(sim.world, ctxOf(sim), e, 2 /* plank: no specific track */, 1);
    expect(sim.world.get(e, SettlerProgress).experience.get(GENERAL_TRACK)).toBe(1);
    expect(sim.world.get(e, SettlerProgress).experience.size).toBe(1);
  });

  it('scales with extracted units and skips a zero-unit swing (XP counts resources, not swings)', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    const ctx = ctxOf(sim);
    grantWorkExperience(sim.world, ctx, e, WOOD, 5); // five completed works at once
    grantWorkExperience(sim.world, ctx, e, WOOD, 0); // a stroke that frees nothing trains nothing
    expect(sim.world.get(e, SettlerProgress).experience.get(WOOD_TRACK)).toBe(50); // 5 units × factor 10
  });
});

describe('a carried parchment raises job experience', () => {
  /** Three works of the fixture's wood track (factor 10) at twice the gain add 30, its whole rating. */
  const USES = 30;

  function parchmentSim(fullExperienceBonusPct?: number): Simulation {
    return new Simulation({ seed: 1, content: withParchment(testContent(), USES, fullExperienceBonusPct) });
  }

  function carrier(sim: Simulation) {
    const e = makeSettler(sim, WOODCUTTER);
    carryParchment(sim, e);
    return e;
  }

  it("doubles the work's own track, never the trade's general one, and wears out once it has added its rated experience", () => {
    const sim = parchmentSim();
    const e = carrier(sim);
    const ctx = ctxOf(sim);
    for (let work = 0; work < 3; work++) grantWorkExperience(sim.world, ctx, e, WOOD, 1);
    expect(sim.world.get(e, Equipment).misc[0]).toBeNull();
    grantWorkExperience(sim.world, ctx, e, WOOD, 1); // the parchment is spent: a whole gain only
    const { experience, skill } = sim.world.get(e, SettlerProgress);
    expect(experience.get(WOOD_TRACK)).toBe(3 * 20 + 10);
    expect(skill?.get(WOOD_TRACK)).toBe(3 * 20 + 10); // a whole work teaches skill at the same raise
    expect(experience.has(GENERAL_TRACK)).toBe(false);
  });

  it('does not wear for a settler a script bars from experience', () => {
    const sim = parchmentSim();
    const e = carrier(sim);
    setMissionBehaviour(sim.world, e, MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE, true);
    grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    expect(sim.world.get(e, Equipment).misc[0]?.degreeOfUse).toBe(fx.fromInt(0));
    expect(sim.world.get(e, SettlerProgress).experience.size).toBe(0);
    expect(sim.world.get(e, SettlerProgress).skill).toBeUndefined();
  });

  it('wears by what it still taught up to full experience, and not at all past it', () => {
    const sim = parchmentSim();
    const e = carrier(sim);
    const woodFactor = sim.content.jobExperience.find((t) => t.typeId === WOOD_TRACK)?.experienceFactor ?? 0;
    // One work short of full: the work itself fills him, so the parchment had nothing left to add.
    setTrackXp(sim.world, e, WOOD_TRACK, EXPERIENCE_MASTERY_XP - woodFactor);
    grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    expect(sim.world.get(e, SettlerProgress).skill?.get(WOOD_TRACK)).toBe(EXPERIENCE_MASTERY_XP);
    expect(sim.world.get(e, Equipment).misc[0]?.degreeOfUse).toBe(fx.fromInt(0));
    // The works still count toward the unlocks.
    expect(sim.world.get(e, SettlerProgress).experience.get(WOOD_TRACK)).toBeGreaterThan(
      EXPERIENCE_MASTERY_XP,
    );
  });

  it('wears on past full experience by the work it helps as a tool, and by no other', () => {
    const sim = parchmentSim(20);
    const e = carrier(sim);
    for (const track of [WOOD_TRACK, GENERAL_TRACK]) setTrackXp(sim.world, e, track, EXPERIENCE_MASTERY_XP);
    const held = () => sim.world.get(e, Equipment).misc[0];
    const used = () => held()?.degreeOfUse ?? 0;
    grantProfessionExperience(sim.world, ctxOf(sim), e);
    grantPartialWork(sim.world, ctxOf(sim), e, WHOLE_WORK);
    expect(used()).toBe(fx.fromInt(0));
    grantProfessionExperience(sim.world, ctxOf(sim), e, true); // the woodcutter's general track, a tenth of it
    const byGeneral = used();
    expect(byGeneral).toBeGreaterThan(0);
    grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    expect(used()).toBeGreaterThan(byGeneral);
    for (let work = 0; work < 2; work++) grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1);
    expect(held()).toBeNull();
  });

  it('counts practice toward full experience, below which every work wears it', () => {
    const HALF_PCT = 50;
    let halfway = 0;
    while (experiencePercent(halfway) < HALF_PCT) halfway++;
    const usedBy = (practicePoints: number, raiseHelps: boolean): number => {
      const sim = parchmentSim(20);
      const e = carrier(sim);
      setTrackXp(sim.world, e, WOOD_TRACK, halfway);
      sim.world.mut(e, SettlerProgress).practice = new Map([[WOODCUTTER, practicePoints]]);
      grantWorkExperience(sim.world, ctxOf(sim), e, WOOD, 1, WHOLE_WORK, raiseHelps);
      return sim.world.get(e, Equipment).misc[0]?.degreeOfUse ?? 0;
    };
    const half = PRACTICE_POINTS_TO_MASTERY / 2;
    expect(usedBy(half, false)).toBe(0);
    expect(usedBy(half, true)).toBeGreaterThan(0);
    expect(usedBy(half - PRACTICE_POINTS_TO_MASTERY / 10, false)).toBeGreaterThan(0);
  });
});

describe('AtomicSystem grants XP on a completed harvest', () => {
  it('a woodcutter completing a wood unit accrues the wood specialization once', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    const strokes = sim.content.jobExperience.find((t) => t.typeId === WOOD_TRACK)?.baseRepeatCounter ?? 0;
    const resource = sim.world.create();
    sim.world.add(resource, Resource, { goodType: WOOD, remaining: 5, harvestAtomic: 24 });
    stampResourceFootprintData(sim.world, resource, anchorOnlyFootprint());
    // The chop is stroke-counted: the track's count of strokes, each run out with its cadence, the last
    // freeing the unit.
    for (let stroke = 0; stroke < strokes; stroke++) {
      expect(sim.world.has(e, Carrying)).toBe(false);
      addCurrentAtomic(sim.world, e, {
        atomicId: 24,
        duration: 1,
        effect: { kind: 'harvest', resource, goodType: WOOD },
        targetEntity: null,
        targetTile: null,
      });
      atomicSystem(sim.world, nextTickCtxOf(sim));
      settleStrokeCadence(sim, e);
    }
    expect(sim.world.get(e, Carrying)).toEqual({ goodType: WOOD, amount: 1 }); // harvest still happens
    expect(sim.world.get(e, SettlerProgress).experience.get(WOOD_TRACK)).toBe(10); // and trained the spec
  });

  it('a felling job trains once, on the stroke that drops the trunk, not by its yield', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    const strokes = sim.content.jobExperience.find((t) => t.typeId === WOOD_TRACK)?.baseRepeatCounter ?? 0;
    const factor = sim.content.jobExperience.find((t) => t.typeId === WOOD_TRACK)?.experienceFactor ?? 0;
    const tree = sim.world.create();
    sim.world.add(tree, Position, { x: fx.fromInt(1), y: fx.fromInt(1) });
    sim.world.add(tree, Resource, { goodType: WOOD, remaining: 4, harvestAtomic: 24 });
    stampResourceFootprintData(sim.world, tree, anchorOnlyFootprint());
    sim.world.add(tree, Felling, { chops: 0 });
    const swing = () => {
      addCurrentAtomic(sim.world, e, {
        atomicId: 24,
        duration: 1,
        effect: { kind: 'harvest', resource: tree, goodType: WOOD },
        targetEntity: null,
        targetTile: null,
      });
      atomicSystem(sim.world, nextTickCtxOf(sim));
      removeCurrentAtomic(sim.world, e); // each swing starts clean
    };
    for (let stroke = 1; stroke < strokes; stroke++) swing(); // nothing extracted yet
    expect(sim.world.get(e, SettlerProgress).experience.size).toBe(0);
    swing(); // the felling stroke - the whole 4-unit trunk drops
    expect(sim.world.has(tree, Resource)).toBe(false);
    expect(sim.world.get(e, SettlerProgress).experience.get(WOOD_TRACK)).toBe(factor); // one work
  });

  it('a felling teaches skill by the time behind it, so a master learns no faster per minute', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = makeSettler(sim, WOODCUTTER);
    const track = sim.content.jobExperience.find((t) => t.typeId === WOOD_TRACK);
    if (track === undefined) throw new Error('the woodcutter needs its wood track');
    // Room for one more whole felling, so the full does not cut what this one teaches.
    const held = EXPERIENCE_MASTERY_XP - track.experienceFactor;
    setTrackXp(sim.world, e, WOOD_TRACK, held);
    const tree = sim.world.create();
    sim.world.add(tree, Position, { x: fx.fromInt(1), y: fx.fromInt(1) });
    sim.world.add(tree, Resource, { goodType: WOOD, remaining: 4, harvestAtomic: 24 });
    stampResourceFootprintData(sim.world, tree, anchorOnlyFootprint());
    sim.world.add(tree, Felling, { chops: 0 });
    let strokes = 0;
    while (sim.world.has(tree, Resource) && strokes < track.baseRepeatCounter) {
      addCurrentAtomic(sim.world, e, {
        atomicId: 24,
        duration: 1,
        effect: { kind: 'harvest', resource: tree, goodType: WOOD },
        targetEntity: null,
        targetTile: null,
      });
      atomicSystem(sim.world, nextTickCtxOf(sim));
      removeCurrentAtomic(sim.world, e);
      strokes++;
    }
    expect(sim.world.has(tree, Resource)).toBe(false);
    expect(strokes).toBeLessThan(track.baseRepeatCounter);
    // The four units carried home take a master as long as a novice.
    const novice = track.baseRepeatCounter;
    const ticksOf = (chops: number) =>
      chops * atomicDuration(sim.content, settlerIdentity(sim.world, sim.content, e), 24) +
      4 * CARRIED_UNIT_WORK_TICKS;
    const progress = sim.world.get(e, SettlerProgress);
    expect(progress.experience.get(WOOD_TRACK)).toBe(held + track.experienceFactor);
    expect(progress.skill?.get(WOOD_TRACK)).toBe(
      held + Math.trunc((track.experienceFactor * ticksOf(strokes)) / ticksOf(novice)),
    );
  });
});
