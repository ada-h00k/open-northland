import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { SARACEN } from '@open-northland/content/catalog/civilizations';
import { BUILDING_WAREHOUSE_01 } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_CIVILIST, JOB_TRADER } from '@open-northland/content/catalog/jobs';
import { components, type Entity, playerCommand, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { placeBuiltSandboxBuilding, spawnSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * A Saracen bazaar between a storehouse and a crowd at leisure: four merchants draw the people around to the
 * stalls to talk, sell wood, clay, stone, spices, crockery and shoes they and the carriers bring over, and buy
 * iron and gold with what the sales and the talks earned. Only the extracted content has the bazaar; the committed catalogue shows the crowd alone.
 */

const MAP_W = 44;
const MAP_H = 30;
const BAZAAR_AT = { x: 24, y: 14 } as const;
const STORE_AT = { x: 13, y: 14 } as const;
/** Cells the crowd starts on, a loose band in front of the storehouse and the stalls. */
const CROWD_AT = [
  [18, 19],
  [20, 21],
  [22, 19],
  [24, 21],
  [26, 19],
  [28, 20],
  [30, 18],
  [16, 21],
] as const;
/** Cells below the bazaar's anchor its crew starts on. */
const CREW_BELOW = 4;
const CREW = [JOB_TRADER, JOB_TRADER, JOB_TRADER, JOB_TRADER, JOB_CARRIER, JOB_CARRIER, JOB_CARRIER] as const;
/** Good slug -> units the storehouse starts with. */
const STORED = [
  ['wood', 100],
  ['mud', 100],
  ['stone', 100],
  ['spice', 100],
  ['food_simple', 100],
  ['crockery', 60],
  ['shoes', 60],
] as const;
const SOLD = ['wood', 'mud', 'stone', 'spice', 'crockery', 'shoes'] as const;
const BOUGHT = ['iron', 'gold'] as const;
/** About eight minutes of trade. */
const RUN_TICKS = 6000;

const { Building, MarketTrade, setStockAmount, Stockpile } = components;

export function marketTypeOf(sim: Simulation): number | undefined {
  return sim.content.buildings.find((type) => type.market !== undefined)?.typeId;
}

interface MarketOrders {
  readonly sold: readonly string[];
  readonly bought: readonly string[];
}

/** A finished bazaar with its whole crew at `at`, set to trade by `orders`. */
export function standBazaar(
  sim: Simulation,
  type: number,
  at: { readonly x: number; readonly y: number },
  { sold, bought }: MarketOrders,
): void {
  const bazaar = placeBuiltSandboxBuilding(sim, type, at.x, at.y, HUMAN_PLAYER, {
    tribe: SARACEN,
  });
  CREW.forEach((job, i) => {
    const entity = spawnSettlerDirect(sim, job, at.x + i, at.y + CREW_BELOW, HUMAN_PLAYER, SARACEN);
    sim.enqueueSetup({ kind: 'assignWorker', entity, building: bazaar, jobPriority: [job] });
  });
  const order = (slug: string, deal: 'sell' | 'buy'): void =>
    sim.enqueue(
      playerCommand(HUMAN_PLAYER, {
        kind: 'setMarketDeal',
        building: bazaar,
        goodType: goodBySlug(sim, slug),
        deal,
      }),
    );
  for (const slug of sold) order(slug, 'sell');
  for (const slug of bought) order(slug, 'buy');
}

function build(sim: Simulation): void {
  const store = placeBuiltSandboxBuilding(sim, BUILDING_WAREHOUSE_01, STORE_AT.x, STORE_AT.y, HUMAN_PLAYER, {
    tribe: SARACEN,
  });
  for (const [slug, units] of STORED) setStockAmount(sim.world, store, goodBySlug(sim, slug), units);
  for (const [x, y] of CROWD_AT) spawnSettlerDirect(sim, JOB_CIVILIST, x, y, HUMAN_PLAYER, SARACEN);
  const type = marketTypeOf(sim);
  if (type !== undefined) standBazaar(sim, type, BAZAAR_AT, { sold: SOLD, bought: BOUGHT });
}

/** Units of `goods` in every house. */
export function unitsHoused(sim: Simulation, goods: readonly string[]): number {
  let units = 0;
  for (const house of sim.world.query(Building, Stockpile) as Iterable<Entity>) {
    const { amounts } = sim.world.get(house, Stockpile);
    for (const slug of goods) units += amounts.get(goodBySlug(sim, slug)) ?? 0;
  }
  return units;
}

export const bazaarScene: SceneDefinition = {
  id: 'bazaar',
  seed: 41,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  graphicTribes: [VIKING, SARACEN],
  initialZoom: 0.9,
  needs: true,
  progression: false,
  runTicks: RUN_TICKS,
  checks: [
    {
      label: 'a bazaar, where the content has one, holds trade value and has bought iron or gold',
      predicate: (sim) =>
        marketTypeOf(sim) === undefined ||
        ([...sim.world.query(MarketTrade)].length === 1 && unitsHoused(sim, BOUGHT) > 0),
    },
  ],
};
