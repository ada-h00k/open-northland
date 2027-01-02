import { type ContentSet, hexDistanceBetween, parseContentSet } from '@open-northland/data';
import {
  Chat,
  isMerchantChat,
  MarketTrade,
  marketGlutOf,
  Owner,
  Stockpile,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { playerCommand, Simulation } from '../../../src/index.js';
import { entityNode } from '../../../src/systems/spatial/nodes.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
import { buildingAt, grassMap, settlerAt, WOOD } from '../economy/production/producer-supply/support.js';
import { BAKERY, CARRIER, HONEY, utilityContent, WAREHOUSE } from '../economy/production/utility-content.js';

// A market: its merchants sell the owner's goods for trade value and buy others for it, at prices the
// owner's own trade moves.

export const PLAYER = 0;
export const ALLY = 1;
export const MAP_WIDTH = 24;
export const MAP_HEIGHT = 6;
export const MARKET_X = 8;
export const MARKET_Y = 2;
/** Out of the way of the stalls, but within a merchant's reach. */
export const FAR = MARKET_X + 13;
const BAZAAR = 95;
export const TRADER = 95;
export const TRADER_TRACK = 95;
export const HANDCART = 1;
export const SHELF = 10;
/** `plank` of the base content, which the fixture's market only brings in. */
export const PLANK = 2;
/** `food_simple` of the base content. */
export const FOOD = 3;
/** The dear good of the fixture's market, a ware homes use; the warehouse shelves it too. */
export const DEAR = HONEY;
const DEAR_AT_HOME = {
  effect: 'cooking',
  deliveryValue: 10,
  minimumHomeLevel: 0,
  capacity: 20,
  fetchBelow: 10,
  useCost: 1,
} as const;
export const MARKET = {
  purse: 400,
  pursePerPerson: 0,
  buyPct: 150,
  sellFloorPct: 40,
  buyCeilingPct: 200,
  recoverySeconds: 600,
  talkValue: 5,
  dealSeconds: 2,
  goods: [
    { goodType: WOOD, value: 20, depth: 10, sellable: true },
    { goodType: DEAR, value: 100, depth: 10, sellable: true },
    { goodType: FOOD, value: 40, depth: 10, sellable: true },
    { goodType: PLANK, value: 50, depth: 10, sellable: false },
  ],
};
export const [WOOD_TRADE, DEAR_TRADE] = MARKET.goods as [(typeof MARKET.goods)[0], (typeof MARKET.goods)[0]];
export const MERCHANTS = 3;
/** A loaf of the fixture's bakery, long enough that its craftsman is at his bench whenever a merchant comes. */
const LONG_CRAFT_TICKS = 1000;
/** Ticks in which a staffed market strikes a handful of deals. */
export const TRADING_TICKS = 3000;

/** A hall with its door in its south wall and one stall before it, two nodes wide: open ground lies between. */
export const STALL = [
  { dx: 1, dy: 5 },
  { dx: 2, dy: 5 },
];
export const STALL_FOOTPRINT = {
  blocked: [...[0, 1, 2, 3, 4].flatMap((dx) => [-4, -3, -2, -1, 0, 1].map((dy) => ({ dx, dy }))), ...STALL],
  door: { dx: 0, dy: 2 },
  // The nodes round the walls, as the pack's houses have them.
  workArea: Object.entries({ 2: [-1, 1, 2, 3, 4], 4: [1, 2, 3], 5: [0, 3], 6: [1, 2, 3] }).flatMap(
    ([dy, row]) => row.map((dx) => ({ dx, dy: Number(dy) })),
  ),
};

export function marketContent(footprint?: typeof STALL_FOOTPRINT): ContentSet {
  const base = utilityContent();
  return parseContentSet(
    withLooks({
      ...base,
      // A tribe with a technology table keeps its settlers' bindings between reads, as every real one does.
      tribes: base.tribes.map((tribe) => ({ ...tribe, technology: { houses: [] } })),
      goods: base.goods.map((good) => (good.typeId === DEAR ? { ...good, homeQuality: DEAR_AT_HOME } : good)),
      jobs: [...base.jobs, { typeId: TRADER, id: 'trader' }],
      jobExperience: [
        ...base.jobExperience,
        { typeId: TRADER_TRACK, id: 'trader_general', jobType: TRADER, experienceFactor: 100 },
      ],
      vehicles: [
        {
          typeId: HANDCART,
          id: 'handcart',
          jobId: CARRIER,
          stockSlots: 15,
          logicSize: 0,
          cargoGoods: [WOOD],
          passengerJobs: [CARRIER, TRADER],
          commanderJob: TRADER,
          hitpoints: 1000,
        },
      ],
      buildings: [
        ...base.buildings.map((type) =>
          type.typeId === BAKERY
            ? { ...type, recipes: type.recipes.map((recipe) => ({ ...recipe, ticks: LONG_CRAFT_TICKS })) }
            : type,
        ),
        {
          typeId: BAZAAR,
          id: 'work_bazaar',
          kind: 'workplace',
          ...(footprint === undefined ? {} : { footprint }),
          workers: [
            { jobType: TRADER, count: MERCHANTS },
            { jobType: CARRIER, count: 1 },
          ],
          stock: MARKET.goods.map(({ goodType }) => ({ goodType, capacity: SHELF, input: true })),
          market: MARKET,
        },
      ],
    }),
  );
}

export interface Town {
  readonly sim: Simulation;
  readonly bazaar: Entity;
  readonly warehouse: Entity;
  readonly merchants: readonly Entity[];
}

export function owned(sim: Simulation, e: Entity): Entity {
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

export function town({
  merchants = 1,
  porter = true,
  wood = 0,
  shelf = 0,
  map = grassMap(MAP_WIDTH, MAP_HEIGHT),
  content = marketContent(),
} = {}): Town {
  const sim = new Simulation({ seed: 1, content, map });
  const warehouse = owned(sim, buildingAt(sim, WAREHOUSE, 0, MARKET_Y, [[WOOD, wood]]));
  const bazaar = owned(sim, buildingAt(sim, BAZAAR, MARKET_X, MARKET_Y, [[WOOD, shelf]]));
  if (porter) owned(sim, settlerAt(sim, MARKET_X, MARKET_Y, CARRIER, bazaar));
  const crew = Array.from({ length: merchants }, () =>
    owned(sim, settlerAt(sim, MARKET_X, MARKET_Y, TRADER, bazaar)),
  );
  return { sim, bazaar, warehouse, merchants: crew };
}

export function order({ sim, bazaar }: Town, goodType: number, deal: 'sell' | 'buy' | 'none'): void {
  sim.enqueue(playerCommand(PLAYER, { kind: 'setMarketDeal', building: bazaar, goodType, deal }));
  sim.step();
}

export const unitsIn = (sim: Simulation, store: Entity, goodType: number): number =>
  sim.world.get(store, Stockpile).amounts.get(goodType) ?? 0;
export const tradeValueOf = ({ sim, bazaar }: Town): number =>
  sim.world.tryGet(bazaar, MarketTrade)?.value ?? 0;
export const withMerchant = (sim: Simulation, neighbour: Entity): boolean => {
  const chat = sim.world.tryGet(neighbour, Chat);
  return chat !== undefined && !chat.seeker && isMerchantChat(chat.kind);
};
export const glutOf = ({ sim }: Town, goodType: number): number => marketGlutOf(sim.world, PLAYER, goodType);

/** The ground round the fixture's door its merchants stroll on, and a customer beside one of them. */
export const AT_STALLS_NODES = 5;
export const offDoor = ({ sim, bazaar }: Town, e: Entity): number => {
  const { terrain } = ctxOf(sim);
  if (terrain === undefined) throw new Error('no terrain in the fixture');
  const [a, b] = [bazaar, e].map((at) => terrain.coordsOf(entityNode(sim.world, terrain, at)));
  return a === undefined || b === undefined ? 0 : hexDistanceBetween(a.x, a.y, b.x, b.y);
};
