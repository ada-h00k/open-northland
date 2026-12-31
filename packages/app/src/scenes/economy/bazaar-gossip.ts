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
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';
import { marketTypeOf, standBazaar, unitsHoused } from './bazaar.js';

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
const IDLERS_AT = [
  [21, 19],
  [24, 21],
  [28, 19],
  [35, 17],
] as const;
const STORED = [
  ['wood', 100],
  ['mud', 100],
  ['food_simple', 100],
] as const;
const BOUGHT = ['iron'] as const;
/** About fifteen minutes of gossip. */
const RUN_TICKS = 11_000;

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
    crew.forEach((job, i) => {
      const entity = spawnSettlerDirect(sim, job, x + i, y + 3, HUMAN_PLAYER, SARACEN);
      sim.enqueueSetup({ kind: 'assignWorker', entity, building, jobPriority: [job] });
    });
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
      label: 'a bazaar, where the content has one, has bought iron with nothing sold',
      predicate: (sim) => marketTypeOf(sim) === undefined || unitsHoused(sim, BOUGHT) > 0,
    },
  ],
};
