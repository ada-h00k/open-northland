import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { SARACEN } from '@open-northland/content/catalog/civilizations';
import {
  BUILDING_JOINERY_01,
  BUILDING_POTTERY_01,
  BUILDING_WAREHOUSE_01,
} from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_CIVILIST, JOB_JOINER, JOB_POTTER } from '@open-northland/content/catalog/jobs';
import { components, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { placeBuiltSandboxBuilding, spawnSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug, settlersOfTribe } from '../sandbox-queries.js';
import { staffRow } from '../setting.js';
import type { SceneDefinition } from '../types.js';
import { marketTypeOf, standBazaar } from './bazaar.js';

/**
 * A Saracen bazaar with nothing to sell, among workshops at work and a few people with nothing to do: both come
 * to its four merchants at the stalls, who buy iron with the trade value the talks alone earn. Only the extracted
 * content has the bazaar; the committed catalogue shows the workshops alone.
 */

const MAP_W = 48;
const MAP_H = 34;
const BAZAAR_AT = { x: 24, y: 13 } as const;
const STORE_AT = { x: 12, y: 13 } as const;
/** Each workshop with its craftsmen, all within the merchants' reach. */
const WORKSHOPS = [
  { type: BUILDING_POTTERY_01, x: 17, y: 22, crew: [JOB_POTTER, JOB_POTTER, JOB_CARRIER] },
  { type: BUILDING_JOINERY_01, x: 30, y: 23, crew: [JOB_JOINER, JOB_JOINER, JOB_CARRIER] },
] as const;
/** Cells below a workshop's anchor its crew starts on. */
const CREW_BELOW = 3;
const IDLERS_AT = [
  [21, 19],
  [24, 21],
  [28, 19],
  [35, 17],
] as const;
const PEOPLE = WORKSHOPS.reduce<number>((men, { crew }) => men + crew.length, IDLERS_AT.length);
const STORED = [
  ['wood', 100],
  ['mud', 100],
  ['food_simple', 100],
] as const;
const BOUGHT = ['iron'] as const;
/** Enough to carry out the set-up orders: the run proves the setting alone, the gossip is for the browser. */
const RUN_TICKS = 20;

const { setStockAmount } = components;

function build(sim: Simulation): void {
  const seat = { tribe: SARACEN };
  const store = placeBuiltSandboxBuilding(
    sim,
    BUILDING_WAREHOUSE_01,
    STORE_AT.x,
    STORE_AT.y,
    HUMAN_PLAYER,
    seat,
  );
  for (const [slug, units] of STORED) setStockAmount(sim.world, store, goodBySlug(sim, slug), units);
  for (const { type, x, y, crew } of WORKSHOPS) {
    const building = placeBuiltSandboxBuilding(sim, type, x, y, HUMAN_PLAYER, seat);
    staffRow(sim, building, crew, { x, y: y + CREW_BELOW }, SARACEN);
  }
  for (const [x, y] of IDLERS_AT) spawnSettlerDirect(sim, JOB_CIVILIST, x, y, HUMAN_PLAYER, SARACEN);
  const type = marketTypeOf(sim);
  if (type !== undefined) standBazaar(sim, type, BAZAAR_AT, { sold: [], bought: BOUGHT });
}

export const bazaarGossipScene: SceneDefinition = {
  id: 'bazaar-gossip',
  seed: 43,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  graphicTribes: [VIKING, SARACEN],
  initialZoom: 0.9,
  needs: true,
  progression: false,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: "the workshops' crews and the people with nothing to do stand around the bazaar's place",
      predicate: (sim) => settlersOfTribe(sim, SARACEN).length >= PEOPLE,
    },
  ],
};
