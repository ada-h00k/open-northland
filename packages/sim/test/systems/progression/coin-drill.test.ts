import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { COIN_DRILL_LIMIT, mayCoinDrill } from '../../../src/systems/progression/coin-drill.js';
import {
  FIGHT_EXPERIENCE_TYPE,
  fightUnitsOfPoints,
} from '../../../src/systems/progression/experience-counters.js';
import {
  ATOMIC_EVENT_TYPE_CHANGE_GOLD,
  ATOMIC_EVENT_TYPE_GET_TRAINING,
} from '../../../src/systems/readviews/animations.js';
import { playedIdentity } from '../../../src/systems/readviews/people/played-identity.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';

const VIKING = 1;
const SOLDIER_JOB = 31;
const TRAIN_ATOMIC = 90;
const NATION_DRILL_LIMIT = 100;
const TRAIN_CLIP_TICKS = 28;
const COIN_FRAME = 2;
const POINTS_FRAME = 22;
const POINTS_PER_COIN = 25;

/** The fixture with the bare soldier's coin-drill clip: one coin, 25 points. */
function drillContent(): ContentSet {
  const base = testContent();
  return parseContentSet({
    ...base,
    atomicAnimations: [
      ...base.atomicAnimations,
      {
        id: 'viking_soldier_train',
        name: 'viking_soldier_train',
        length: TRAIN_CLIP_TICKS,
        events: [
          { at: COIN_FRAME, type: ATOMIC_EVENT_TYPE_CHANGE_GOLD, value: -1 },
          { at: POINTS_FRAME, type: ATOMIC_EVENT_TYPE_GET_TRAINING, value: POINTS_PER_COIN },
        ],
      },
    ],
    tribes: base.tribes.map((t) =>
      t.typeId === VIKING
        ? {
            ...t,
            atomicBindings: [
              ...t.atomicBindings,
              { jobType: SOLDIER_JOB, atomicId: TRAIN_ATOMIC, animation: 'viking_soldier_train' },
            ],
          }
        : t,
    ),
  });
}

function pointsHeld(points: number): ReadonlyMap<number, number> {
  return new Map([[FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(points)]]);
}

describe('mayCoinDrill', () => {
  it("drills up to the soldier's nation limit instead of the engine's", () => {
    const plain = drillContent();
    const nation = withNationTraits(plain, VIKING, { soldierDrillLimit: NATION_DRILL_LIMIT });
    const soldier = playedIdentity(VIKING, SOLDIER_JOB);
    const veteran = pointsHeld(COIN_DRILL_LIMIT);
    expect(mayCoinDrill(plain, soldier, undefined, veteran)).toBe(false);
    expect(mayCoinDrill(nation, soldier, undefined, veteran)).toBe(true);
    expect(mayCoinDrill(nation, soldier, undefined, pointsHeld(NATION_DRILL_LIMIT - 1))).toBe(true);
    expect(mayCoinDrill(nation, soldier, undefined, pointsHeld(NATION_DRILL_LIMIT))).toBe(false);
  });
});
