import { type ContentSet, DEFENCE_TRACK } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { SettlerProgress } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import {
  BLOW_TAKEN_POINTS_RATE,
  DEFENCE_SHOT_POINTS_RATE,
  FIGHT_EXPERIENCE_TYPE,
  fightUnitsPerClipTick,
  grantBlowTakenExperience,
  grantDefenceExperience,
  grantFightExperience,
  MELEE_BLOW_POINTS_RATE,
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
  /** The defence units a novice holds after one wounding arrow. */
  function unitsAfterArrow(content: ContentSet): number {
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(4, 4) });
    const e = settlerAt(sim, { jobType: SOLDIER_JOB });
    grantDefenceExperience(sim.world, ctxOf(sim), e, ARROW_CLIP_TICKS, 'living');
    return sim.world.get(e, SettlerProgress).experience.get(DEFENCE_TRACK) ?? 0;
  }

  it('takes the bonus of a nation that learns to fight faster, not the cut of one that learns slower', () => {
    const plain = testContent();
    const arrow = ARROW_CLIP_TICKS * fightUnitsPerClipTick(DEFENCE_SHOT_POINTS_RATE);
    expect(unitsAfterArrow(plain)).toBe(arrow);
    const faster = withNationTraits(plain, VIKING, { fightExperiencePct: FASTER_PCT });
    expect(unitsAfterArrow(faster)).toBe(2 * arrow);
    const slower = withNationTraits(plain, VIKING, { fightExperiencePct: SLOWER_PCT });
    expect(unitsAfterArrow(slower)).toBe(arrow);
  });
});
