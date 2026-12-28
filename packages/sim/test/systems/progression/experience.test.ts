import { type ContentSet, DEFENCE_TRACK, MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Equipment, SettlerProgress, setMissionBehaviour } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, Simulation } from '../../../src/index.js';
import {
  BLOW_TAKEN_POINTS_RATE,
  DEFENCE_EXPERIENCE_FULL_UNITS,
  DEFENCE_SHOT_POINTS_RATE,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
  FIGHT_EXPERIENCE_UNITS_PER_POINT,
  type FightBlowTarget,
  fightUnitsPerClipTick,
  grantBlowTakenExperience,
  grantDefenceExperience,
  grantDrillPoints,
  grantFightExperience,
  MELEE_BLOW_POINTS_RATE,
  RAISE_USES_PER_FIGHT_UNIT,
  slowedFightUnits,
  WHOLE_CLIP,
} from '../../../src/systems/progression/experience.js';
import { WEAPON_MAIN_TYPE } from '../../../src/systems/readviews/combat.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

const VIKING = 1;
const SOLDIER_JOB = 31;
const FASTER_PCT = 200;
const SLOWER_PCT = 50;
const BLOW_TAKEN_CLIP_TICKS = 10;
/** One tick of melee clip earns an odd 3 units, so half of it shows the rounding. */
const ONE_TICK = 1;

const ARROW_CLIP_TICKS = 24;

/** The personal fight units a fresh soldier holds after one blow taken and one melee blow struck. */
function unitsAfterBlows(content: ContentSet, blowTaken: boolean): number {
  const sim = new Simulation({ seed: 1, content, map: grassCellMap(4, 4) });
  const e = settlerAt(sim, { jobType: SOLDIER_JOB });
  const ctx = ctxOf(sim);
  if (blowTaken) grantBlowTakenExperience(sim.world, ctx, e, BLOW_TAKEN_CLIP_TICKS, WHOLE_CLIP);
  else
    grantFightExperience(sim.world, ctx, e, WEAPON_MAIN_TYPE.SWORD, 'melee', ONE_TICK, 'living', WHOLE_CLIP);
  return sim.world.get(e, SettlerProgress).experience.get(FIGHT_EXPERIENCE_TYPE.PERSONAL) ?? 0;
}

describe('personal fight experience', () => {
  it("scales every gain by the settler's nation, rounded to the nearest unit", () => {
    const plain = testContent();
    const faster = withNationTraits(plain, VIKING, { fightExperiencePct: FASTER_PCT });
    const slower = withNationTraits(plain, VIKING, { fightExperiencePct: SLOWER_PCT });
    const taken = BLOW_TAKEN_CLIP_TICKS * fightUnitsPerClipTick(BLOW_TAKEN_POINTS_RATE);
    const struck = fightUnitsPerClipTick(MELEE_BLOW_POINTS_RATE);
    expect(unitsAfterBlows(plain, true)).toBe(taken);
    expect(unitsAfterBlows(faster, true)).toBe(2 * taken);
    expect(unitsAfterBlows(slower, true)).toBe(taken / 2);
    expect(unitsAfterBlows(plain, false)).toBe(struck);
    expect(unitsAfterBlows(slower, false)).toBe(Math.ceil(struck / 2));
  });
});

describe('defence experience', () => {
  /** The defence units one arrow landed on `target` teaches a person who holds `held` of them. */
  function unitsOfArrow(content: ContentSet, target: FightBlowTarget = 'living', held = 0): number {
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(4, 4) });
    const e = settlerAt(sim, { jobType: SOLDIER_JOB });
    sim.world.mut(e, SettlerProgress).experience.set(DEFENCE_TRACK, held);
    grantDefenceExperience(sim.world, ctxOf(sim), e, ARROW_CLIP_TICKS, target);
    return (sim.world.get(e, SettlerProgress).experience.get(DEFENCE_TRACK) ?? 0) - held;
  }

  it('grows by a quarter from a structure, and slower the more a person holds', () => {
    const plain = testContent();
    const arrow = ARROW_CLIP_TICKS * fightUnitsPerClipTick(DEFENCE_SHOT_POINTS_RATE);
    const held = DEFENCE_EXPERIENCE_FULL_UNITS / 2;
    expect(unitsOfArrow(plain, 'structure')).toBe(arrow / 4);
    expect(unitsOfArrow(plain, 'living', held)).toBe(slowedFightUnits(arrow, held));
    expect(slowedFightUnits(arrow, held)).toBeLessThan(arrow);
  });

  it('takes the bonus of a nation that learns to fight faster, not the cut of one that learns slower', () => {
    const plain = testContent();
    const arrow = ARROW_CLIP_TICKS * fightUnitsPerClipTick(DEFENCE_SHOT_POINTS_RATE);
    expect(unitsOfArrow(plain)).toBe(arrow);
    const faster = withNationTraits(plain, VIKING, { fightExperiencePct: FASTER_PCT });
    expect(unitsOfArrow(faster)).toBe(2 * arrow);
    const slower = withNationTraits(plain, VIKING, { fightExperiencePct: SLOWER_PCT });
    expect(unitsOfArrow(slower)).toBe(arrow);
  });
});

describe('a carried parchment in a fight', () => {
  const PARCHMENT = 997;
  const CLIP_TICKS = 16;
  const TAKEN = CLIP_TICKS * fightUnitsPerClipTick(BLOW_TAKEN_POINTS_RATE);
  /** Two blows taken at twice the gain spend it. */
  const RAISE = { pct: 200, uses: 2 * TAKEN * RAISE_USES_PER_FIGHT_UNIT } as const;

  function bearer(): { sim: Simulation; e: Entity } {
    const base = testContent();
    const sample = base.goods[0];
    if (sample === undefined) throw new Error('expected at least one good in testContent');
    const parchment = {
      ...sample,
      typeId: PARCHMENT,
      id: 'parchment',
      equip: { category: 'misc' as const, wears: true, uses: RAISE.uses, experienceGainPct: RAISE.pct },
    };
    const content = { ...base, goods: [...base.goods, parchment] };
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(4, 4) });
    const e = settlerAt(sim, { jobType: SOLDIER_JOB });
    const unused = { goodType: PARCHMENT, degreeOfUse: fx.fromInt(0) };
    sim.world.add(e, Equipment, { tool: null, weapon: null, armor: null, boots: null, misc: [unused] });
    return { sim, e };
  }
  const unitsOf = (sim: Simulation, e: Entity, counter: number): number =>
    sim.world.get(e, SettlerProgress).experience.get(counter) ?? 0;
  const wearOf = (sim: Simulation, e: Entity) => sim.world.get(e, Equipment).misc[0]?.degreeOfUse;

  it('doubles what a blow taken teaches until it has added its rated experience', () => {
    const { sim, e } = bearer();
    const blow = (): number => {
      const held = unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL);
      grantBlowTakenExperience(sim.world, ctxOf(sim), e, CLIP_TICKS, WHOLE_CLIP);
      return unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL) - held;
    };
    expect(blow()).toBe(2 * TAKEN);
    expect(wearOf(sim, e)).toBe(fx.div(fx.fromInt(1), fx.fromInt(2)));
    blow();
    expect(wearOf(sim, e)).toBeUndefined();
    expect(blow()).toBe(slowedFightUnits(TAKEN, 4 * TAKEN));
  });

  it('doubles a blow struck, a catapult hit and an arrow from a building on alarm', () => {
    const { sim, e } = bearer();
    const ctx = ctxOf(sim);
    grantFightExperience(sim.world, ctx, e, WEAPON_MAIN_TYPE.SWORD, 'melee', ONE_TICK, 'living', WHOLE_CLIP);
    expect(unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL)).toBe(
      2 * fightUnitsPerClipTick(MELEE_BLOW_POINTS_RATE),
    );
    grantDefenceExperience(sim.world, ctx, e, ONE_TICK, 'living');
    expect(unitsOf(sim, e, DEFENCE_TRACK)).toBe(2 * fightUnitsPerClipTick(DEFENCE_SHOT_POINTS_RATE));
    const { CATAPULT } = WEAPON_MAIN_TYPE;
    grantFightExperience(sim.world, ctx, e, CATAPULT, 'shot', ONE_TICK, 'structure', WHOLE_CLIP);
    expect(unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.CATAPULT)).toBe(2);
  });

  it('wears by no more than a full counter took, and not at all once it is full or a script bars him', () => {
    const { sim, e } = bearer();
    const experience = sim.world.mut(e, SettlerProgress).experience;
    experience.set(FIGHT_EXPERIENCE_TYPE.PERSONAL, FIGHT_EXPERIENCE_FULL_UNITS);
    grantBlowTakenExperience(sim.world, ctxOf(sim), e, CLIP_TICKS, WHOLE_CLIP);
    expect(unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL)).toBe(FIGHT_EXPERIENCE_FULL_UNITS);
    expect(wearOf(sim, e)).toBe(fx.fromInt(0));
    sim.world.mut(e, SettlerProgress).experience.set(FIGHT_EXPERIENCE_TYPE.PERSONAL, 0);
    setMissionBehaviour(sim.world, e, MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE, true);
    grantBlowTakenExperience(sim.world, ctxOf(sim), e, CLIP_TICKS, WHOLE_CLIP);
    expect(unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL)).toBe(0);
    expect(wearOf(sim, e)).toBe(fx.fromInt(0));
  });

  it('adds nothing to a coin drill and does not wear by one', () => {
    const { sim, e } = bearer();
    grantDrillPoints(sim.world, e, 1);
    expect(unitsOf(sim, e, FIGHT_EXPERIENCE_TYPE.PERSONAL)).toBe(FIGHT_EXPERIENCE_UNITS_PER_POINT);
    expect(wearOf(sim, e)).toBe(fx.fromInt(0));
  });
});
