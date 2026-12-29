import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { ComputerDifficulty } from '../../../../../src/components/index.js';
import { contentIndex } from '../../../../../src/core/content-index.js';
import type { Simulation } from '../../../../../src/index.js';
import { ownedBuildings } from '../../../../../src/systems/ai-shared/seat-roster.js';
import {
  towerUpgradePays,
  upperTowerPays,
} from '../../../../../src/systems/computer-player/build-order/supply/upper-tower.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import {
  aiSim,
  ctxOf,
  HQ_TYPE,
  makeAiSeat,
  SEAT,
  spawnMen,
  TOWER_TYPE,
  VIKING,
  WOOD,
} from '../../support.js';

const LOWER_TOWER_TYPE = 92;
const LOWER_POSTS = 2;
const BOWMAN = 40;
/** What each tier takes; an upper tower raised at once pays both. */
const LOWER_WOOD = 1;
const UPPER_WOOD = 2;
const BOTH_TIERS_WOOD = LOWER_WOOD + UPPER_WOOD;
const SPOTS = [
  { x: 40, y: 20 },
  { x: 40, y: 30 },
  { x: 50, y: 25 },
];

/** The fixture content with a lower tier under its tower. */
function tieredTowers(): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          typeId: LOWER_TOWER_TYPE,
          id: 'tower_00',
          kind: 'tower',
          upgradeTarget: TOWER_TYPE,
          workers: [{ jobType: BOWMAN, count: LOWER_POSTS }],
          construction: [{ goodType: WOOD, amount: LOWER_WOOD }],
        },
      ],
    }),
  );
}

interface Seat {
  readonly towers: number;
  readonly archers: number;
  readonly wood: number;
  readonly difficulty?: ComputerDifficulty;
}

/** A seat of `towers` lower towers standing, `archers` and a store of `wood`. */
function seat({ towers, archers, wood, difficulty = 'hard' }: Seat): Simulation {
  const sim = aiSim(1, tieredTowers());
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, HQ_TYPE, VIKING),
    x: 30,
    y: 16,
    owner: SEAT,
    initialGoods: [{ good: WOOD, amount: wood }],
  });
  for (const at of SPOTS.slice(0, towers))
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, LOWER_TOWER_TYPE, VIKING),
      ...at,
      owner: SEAT,
    });
  spawnMen(sim, archers, BOWMAN);
  sim.step();
  makeAiSeat(sim, SEAT, undefined, difficulty);
  return sim;
}

function towerOf(sim: Simulation, type: number) {
  const tower = contentIndex(sim.content).buildings.get(type);
  if (tower === undefined) throw new Error(`setup: no tower ${type}`);
  return tower;
}

const contextOf = (sim: Simulation) => ({ ...ctxOf(sim), content: sim.content });
const raisesUpper = (sim: Simulation): boolean =>
  upperTowerPays(sim.world, contextOf(sim), SEAT, ownedBuildings(sim.world, SEAT), towerOf(sim, TOWER_TYPE));
const lifts = (sim: Simulation, wish: number): boolean =>
  towerUpgradePays(
    sim.world,
    contextOf(sim),
    SEAT,
    ownedBuildings(sim.world, SEAT),
    towerOf(sim, LOWER_TOWER_TYPE),
    wish,
  );

describe('upperTowerPays', () => {
  it('raises the first two towers as the lower tier, then the upper one its store can pay', () => {
    expect(raisesUpper(seat({ towers: 1, archers: 0, wood: BOTH_TIERS_WOOD }))).toBe(false);
    expect(raisesUpper(seat({ towers: 2, archers: 0, wood: BOTH_TIERS_WOOD }))).toBe(true);
    expect(raisesUpper(seat({ towers: 2, archers: 0, wood: BOTH_TIERS_WOOD - 1 }))).toBe(false);
  });

  it('leaves the levels below hard their upper tower', () => {
    expect(raisesUpper(seat({ towers: 0, archers: 0, wood: 0, difficulty: 'medium' }))).toBe(true);
  });
});

describe('towerUpgradePays', () => {
  const tooMany = 2 * LOWER_POSTS + 1;

  it('lifts a tower once as many stand as the seat wants and it has archers past their posts', () => {
    expect(lifts(seat({ towers: 2, archers: tooMany, wood: UPPER_WOOD }), 2)).toBe(true);
    expect(lifts(seat({ towers: 2, archers: tooMany, wood: UPPER_WOOD }), 3)).toBe(false);
    expect(lifts(seat({ towers: 2, archers: tooMany - 1, wood: UPPER_WOOD }), 2)).toBe(false);
    expect(lifts(seat({ towers: 2, archers: tooMany, wood: 0 }), 2)).toBe(false);
  });
});
