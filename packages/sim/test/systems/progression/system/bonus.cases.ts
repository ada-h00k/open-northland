import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  Equipment,
  type EquipmentSlot,
  Felling,
  MISC_EQUIP_SLOTS,
  Position,
  Resource,
  SettlerProgress,
} from '../../../../src/components/index.js';
import { fx, Simulation } from '../../../../src/index.js';
import { BARE_HANDS_WORK_FACTOR_PCT } from '../../../../src/systems/equipment/index.js';
import {
  anchorOnlyFootprint,
  atomicSystem,
  EXPERIENCE_MASTERY_POINTS,
  EXPERIENCE_MASTERY_XP,
  EXPERIENCE_XP_PER_POINT,
  experiencePercent,
  experienceRepeats,
  FIGHT_EXPERIENCE_FULL,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
  FIGHT_GAIN_PCT_AT_FULL,
  fightUnitsOfPoints,
  fightUnitsWith,
  jobExperiencePercent,
  personalFightPoints,
  slowedFightUnits,
  stampResourceFootprintData,
  strokesPerUnit,
  WEAPON_MAIN_TYPE,
  withFightExperience,
} from '../../../../src/systems/index.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf, nextTickCtxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { settleStrokeCadence } from '../../../fixtures/strokes.js';
import { grassCellMap as grassMap } from '../../../fixtures/terrain.js';
import {
  CARPENTER,
  CARPENTER_GENERAL_TRACK,
  CARRIER,
  CARRIER_TRACK,
  WOOD,
  WOOD_TRACK,
  WOODCUTTER,
} from './support.js';

describe('experiencePercent - the raw XP → percent curve', () => {
  it('rises steeply at first, slows toward 100 at mastery and stays there', () => {
    const points = (n: number) => n * EXPERIENCE_XP_PER_POINT;
    expect(experiencePercent(-3)).toBe(0);
    expect(experiencePercent(0)).toBe(0);
    expect(experiencePercent(points(1))).toBe(3);
    expect(experiencePercent(points(10))).toBe(12);
    expect(experiencePercent(points(100))).toBe(49);
    expect(experiencePercent(10_205)).toBe(49);
    expect(experiencePercent(10_206)).toBe(50);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP / 2)).toBe(65);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP - 1)).toBe(99);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP)).toBe(100);
    expect(experiencePercent(EXPERIENCE_MASTERY_XP + 500)).toBe(100);
  });
});

describe('the blow-time rates of the personal fight counter', () => {
  it('slows a fight gain linearly with the counter it lands on, to its share at full', () => {
    const gain = fightUnitsOfPoints(10);
    const halfwayPct = (100 + FIGHT_GAIN_PCT_AT_FULL) / 2;
    expect(slowedFightUnits(gain, 0)).toBe(gain);
    expect(slowedFightUnits(gain, FIGHT_EXPERIENCE_FULL_UNITS / 2)).toBe((gain * halfwayPct) / 100);
    expect(slowedFightUnits(gain, FIGHT_EXPERIENCE_FULL_UNITS)).toBe((gain * FIGHT_GAIN_PCT_AT_FULL) / 100);
    expect(slowedFightUnits(1, FIGHT_EXPERIENCE_FULL_UNITS / 2)).toBe(1); // rounded to the nearest unit
  });
});

describe('withFightExperience - personal fight units raise a blow', () => {
  it('scales a column linearly to +40% at full experience, truncating', () => {
    expect(withFightExperience(3800, 0)).toBe(3800);
    expect(withFightExperience(3801, FIGHT_EXPERIENCE_FULL_UNITS / 2)).toBe(4561); // 3801 * 1.2, truncated
    expect(withFightExperience(3800, FIGHT_EXPERIENCE_FULL_UNITS)).toBe(5320);
    expect(withFightExperience(0, FIGHT_EXPERIENCE_FULL_UNITS)).toBe(0); // a missing column stays 0
  });

  it('every weapon class but the catapult reads the one personal counter', () => {
    const units = fightUnitsOfPoints(40) + 1;
    const xp = new Map([[FIGHT_EXPERIENCE_TYPE.PERSONAL, units]]);
    expect(fightUnitsWith(xp, WEAPON_MAIN_TYPE.SWORD)).toBe(units);
    expect(fightUnitsWith(xp, WEAPON_MAIN_TYPE.BOW)).toBe(units);
    expect(fightUnitsWith(xp, WEAPON_MAIN_TYPE.CATAPULT)).toBe(0);
    expect(fightUnitsWith(xp, null)).toBe(0); // a class-less weapon
    expect(personalFightPoints(xp)).toBe(40); // whole points, the part truncated
  });
});

describe('jobExperiencePercent - product-specific track with a general fallback', () => {
  const HALF_MASTERY_XP = EXPERIENCE_MASTERY_XP / 2;
  const HALF_MASTERY_PCT = experiencePercent(HALF_MASTERY_XP);

  it('uses general trade experience for a product without its own specialization', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const carpenter = settlerAt(sim, { jobType: CARPENTER });
    sim.world.mut(carpenter, SettlerProgress).experience.set(CARPENTER_GENERAL_TRACK, HALF_MASTERY_XP);
    expect(jobExperiencePercent(sim.world, ctxOf(sim), carpenter, WOOD)).toBe(HALF_MASTERY_PCT);
  });

  it('reads the general track for a good-less work', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const carpenter = settlerAt(sim, { jobType: CARPENTER });
    sim.world.mut(carpenter, SettlerProgress).experience.set(CARPENTER_GENERAL_TRACK, HALF_MASTERY_XP);
    expect(jobExperiencePercent(sim.world, ctxOf(sim), carpenter, null)).toBe(HALF_MASTERY_PCT);
  });

  it('uses one specialization for every product variant listed on its track', () => {
    const base = testContent();
    const sharedTrack = base.jobExperience.find((track) => track.typeId === 4);
    if (sharedTrack === undefined) throw new Error('fixture lacks its carpenter product track');
    const content = {
      ...base,
      jobExperience: base.jobExperience.map((track) =>
        track.typeId === sharedTrack.typeId ? { ...track, goodTypes: [...track.goodTypes, WOOD] } : track,
      ),
    };
    const sim = new Simulation({ seed: 1, content });
    const carpenter = settlerAt(sim, { jobType: CARPENTER });
    // The curve reads raw XP whatever the track's factor.
    sim.world.mut(carpenter, SettlerProgress).experience.set(sharedTrack.typeId, HALF_MASTERY_XP);
    expect(jobExperiencePercent(sim.world, ctxOf(sim), carpenter, WOOD)).toBe(HALF_MASTERY_PCT);
  });

  it('a carrier with heavy delivery XP still reads 0 (its XP is display-only)', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const carrier = settlerAt(sim, { jobType: CARRIER });
    sim.world.mut(carrier, SettlerProgress).experience.set(CARRIER_TRACK, 100_000);
    expect(jobExperiencePercent(sim.world, ctxOf(sim), carrier, WOOD)).toBe(0);
  });
});

describe("strokes rule wiring - experience and a tool cut a gatherer's strokes per unit", () => {
  const MASTERY_XP = EXPERIENCE_MASTERY_POINTS * EXPERIENCE_XP_PER_POINT;
  const MASTERY_PCT = 100;
  const TOOL_IRON = 12; // fixture `tool_iron`
  const IRON_WORK_FACTOR_PCT = 175; // its `workFactorPct`
  const HARVEST_WOOD = 24; // the woodcutter's stroke-counted chop clip
  const STROKE_GUARD = 100;
  const trackStrokes = () =>
    testContent().jobExperience.find((t) => t.typeId === WOOD_TRACK)?.baseRepeatCounter ?? 0;

  /** Counted strokes a woodcutter with `xp` on its wood track (and an optional tool) lands before the
   *  fixture tree falls. */
  const fell = (xp: number, tool?: number) => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const e = settlerAt(sim, { jobType: WOODCUTTER, position: { x: fx.fromInt(1), y: fx.fromInt(0) } });
    if (xp > 0) sim.world.mut(e, SettlerProgress).experience.set(WOOD_TRACK, xp);
    if (tool !== undefined) {
      sim.world.add(e, Equipment, {
        boots: null,
        tool: { goodType: tool, degreeOfUse: fx.fromInt(0) },
        weapon: null,
        armor: null,
        misc: new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null),
      });
    }
    const tree = sim.world.create();
    sim.world.add(tree, Position, { x: fx.fromInt(1), y: fx.fromInt(0) });
    sim.world.add(tree, Resource, { goodType: WOOD, remaining: 4, harvestAtomic: HARVEST_WOOD });
    stampResourceFootprintData(sim.world, tree, anchorOnlyFootprint());
    sim.world.add(tree, Felling, { chops: 0 });
    // Each counted stroke starts its own atomic; the executor's cadence (follow-through, rest) runs out
    // between them and counts nothing.
    let strokes = 0;
    while (sim.world.has(tree, Felling) && strokes < STROKE_GUARD) {
      addCurrentAtomic(sim.world, e, {
        atomicId: HARVEST_WOOD,
        duration: 1,
        effect: { kind: 'harvest', resource: tree, goodType: WOOD },
        targetEntity: tree,
        targetTile: null,
      });
      atomicSystem(sim.world, nextTickCtxOf(sim));
      strokes += 1;
      settleStrokeCadence(sim, e);
    }
    const wear = sim.world.tryGet(e, Equipment)?.tool?.degreeOfUse ?? 0;
    return { strokes, wear };
  };

  it('the executor fells in exactly those counts', () => {
    const base = trackStrokes();
    expect(fell(0).strokes).toBe(base);
    expect(fell(MASTERY_XP).strokes).toBe(strokesPerUnit(base, MASTERY_PCT, BARE_HANDS_WORK_FACTOR_PCT));
    expect(fell(0, TOOL_IRON).strokes).toBe(strokesPerUnit(base, 0, IRON_WORK_FACTOR_PCT));
    expect(fell(MASTERY_XP, TOOL_IRON).strokes).toBe(1);
  });

  it('every counted stroke wears the tool, the ones that fell nothing included; the cadence wears none', () => {
    const single = fell(MASTERY_XP, TOOL_IRON);
    const novice = fell(0, TOOL_IRON);
    expect(single.wear).toBeGreaterThan(0);
    expect(novice.wear).toBe(single.wear * novice.strokes);
  });
});
