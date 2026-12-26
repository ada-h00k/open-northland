import { type ContentSet, DEFENCE_TRACK } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { SettlerProgress } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import {
  BLOW_TAKEN_POINTS_RATE,
  DEFENCE_EXPERIENCE_FULL_UNITS,
  DEFENCE_SHOT_POINTS_RATE,
  FIGHT_EXPERIENCE_TYPE,
  type FightBlowTarget,
  fightUnitsPerClipTick,
  grantBlowTakenExperience,
  grantDefenceExperience,
  grantFightExperience,
  MELEE_BLOW_POINTS_RATE,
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
