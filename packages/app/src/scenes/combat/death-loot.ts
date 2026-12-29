import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { components, fx, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSandboxSettler } from '@open-northland/world/game/sandbox/index';
import { blueLivingSettlers, enemyLivingSettlers, goodBySlug, yardGood } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/** The mead count is exact: scene worlds run with needs off and mead restores only hunger and fatigue,
 *  so nobody sips. */

const MAP_W = 20;
const MAP_H = 16;

/** The facing rank columns and the rows they hold, in cells. */
const BLUE_X = 8;
const RED_X = 11;
const ROW_FIRST = 5;
const ROW_LAST = 9;
const PER_SIDE = ROW_LAST - ROW_FIRST + 1;

/** Part-used gear, which drops with its wear. */
const SHOES_USED_PCT = 50;
/** The most the few steps to the fight take off a pair, in pairs. */
const WALKED_PAIR = 0.05;

const { openedDegreeAt, Position, Stockpile } = components;

/** A floor for the loot checks, not the expected casualty count. */
const MIN_CASUALTIES = 4;

function build(sim: Simulation): void {
  const gear = {
    weapon: { goodType: goodBySlug(sim, 'sword_short') },
    armor: { goodType: goodBySlug(sim, 'armor_chain') },
    boots: { goodType: goodBySlug(sim, 'shoes'), degreeOfUsePct: SHOES_USED_PCT },
    misc: [{ goodType: goodBySlug(sim, 'mead') }],
  };
  for (let y = ROW_FIRST; y <= ROW_LAST; y++) {
    for (const [x, owner] of [
      [BLUE_X, HUMAN_PLAYER],
      [RED_X, ENEMY_PLAYER],
    ] as const) {
      spawnSandboxSettler(sim, ARMED.shortSword, x, y, owner, {
        equipment: gear,
      });
    }
  }
}

function casualties(sim: Simulation): number {
  return 2 * PER_SIDE - blueLivingSettlers(sim) - enemyLivingSettlers(sim);
}

/** The pairs of shoes on the ground, a part-used one counted as the share of it left. */
function pairsLeft(sim: Simulation): number {
  const shoes = goodBySlug(sim, 'shoes');
  let left = 0;
  for (const heap of sim.world.query(Stockpile, Position)) {
    left += sim.world.get(heap, Stockpile).amounts.get(shoes) ?? 0;
    left -= fx.toFloat(openedDegreeAt(sim.world, heap, shoes));
  }
  return left;
}

export const deathLootScene: SceneDefinition = {
  id: 'death-loot',
  seed: 5,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: 400,
  initialZoom: 2.5, // a dropped heap is only a few pixels at the default zoom
  checks: [
    {
      label: 'the two files really fought (enough men fell to loot)',
      predicate: (sim) => casualties(sim) >= MIN_CASUALTIES,
    },
    {
      label: 'every fallen soldier left his sword, his armor and his full mead on the field',
      predicate: (sim) => {
        const fallen = casualties(sim);
        return (
          yardGood(sim, goodBySlug(sim, 'sword_short')) === fallen &&
          yardGood(sim, goodBySlug(sim, 'armor_chain')) === fallen &&
          yardGood(sim, goodBySlug(sim, 'mead')) === fallen
        );
      },
    },
    {
      label: 'the half-walked shoes lie there too, with half a pair of wear left of each',
      predicate: (sim) => {
        const left = pairsLeft(sim) / casualties(sim);
        return left <= SHOES_USED_PCT / 100 && left > SHOES_USED_PCT / 100 - WALKED_PAIR;
      },
    },
  ],
};
