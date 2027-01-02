import {
  type ContentSet,
  hexDistanceBetween,
  MISSION_BEHAVIOUR,
  parseContentSet,
} from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Carrying,
  Chat,
  CurrentAtomic,
  GLUT_PER_UNIT,
  IdleSince,
  isMerchantChat,
  JobAssignment,
  LISTEN_ATOMIC_ID,
  MarketTrade,
  MoveGoal,
  marketGlutOf,
  needsEnabled,
  Owner,
  PickupClaim,
  Position,
  playerBit,
  Resting,
  Rider,
  Settler,
  SettlerNeeds,
  Stockpile,
  StoreSharing,
  Stranded,
  SupplyRun,
  setStockAmount,
  stampMissionBehaviour,
  TradeRoute,
  VisitRest,
  writeMarketGlut,
} from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  marketTurnoverView,
  parseSaveGame,
  playerCommand,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
import { positionOfNode } from '../../../src/nav/halfcell.js';
import type { NodeId } from '../../../src/nav/terrain/index.js';
import { bindEmployment } from '../../../src/systems/economy/jobs/index.js';
import { foodSourcesOf } from '../../../src/systems/family/food-sources.js';
import { qualitySources } from '../../../src/systems/family/quality-search.js';
import {
  isNextAtDeals,
  marketBuyPrice,
  marketBuys,
  marketPricePct,
  marketSellPrice,
  setMarketDeal,
} from '../../../src/systems/market/index.js';
import { keepCredit } from '../../../src/systems/progression/index.js';
import { interactionCell } from '../../../src/systems/settlers/targets/index.js';
import { DEAL_TALK_TICKS, VISIT_IDLE_REST_TICKS } from '../../../src/systems/social/index.js';
import { entityNode } from '../../../src/systems/spatial/nodes.js';
import { workshopWorkforce } from '../../../src/systems/stores/workshop-workforce.js';
import { createVehicle } from '../../../src/systems/vehicles/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
import { FULL_TRADE_XP, PAIR_EARNED } from '../../fixtures/pair-lift.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { waterColumnMap, waterRowMap } from '../../fixtures/terrain.js';
import { buildingAt, grassMap, settlerAt, WOOD } from '../economy/production/producer-supply/support.js';
import {
  BAKERY,
  CARRIER,
  HONEY,
  OPERATOR,
  utilityContent,
  WAREHOUSE,
  WATER,
} from '../economy/production/utility-content.js';

// A market: its merchants sell the owner's goods for trade value and buy others for it, at prices the
// owner's own trade moves.

const PLAYER = 0;
const ALLY = 1;
const MAP_WIDTH = 24;
const MAP_HEIGHT = 6;
const MARKET_X = 8;
const MARKET_Y = 2;
/** Out of the way of the stalls, but within a merchant's reach. */
const FAR = MARKET_X + 13;
const BAZAAR = 95;
const TRADER = 95;
const TRADER_TRACK = 95;
const HANDCART = 1;
const SHELF = 10;
/** `plank` of the base content, which the fixture's market only brings in. */
const PLANK = 2;
/** `food_simple` of the base content. */
const FOOD = 3;
/** The dear good of the fixture's market, a ware homes use; the warehouse shelves it too. */
const DEAR = HONEY;
const DEAR_AT_HOME = {
  effect: 'cooking',
  deliveryValue: 10,
  minimumHomeLevel: 0,
  capacity: 20,
  fetchBelow: 10,
  useCost: 1,
} as const;
const MARKET = {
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
const [WOOD_TRADE, DEAR_TRADE] = MARKET.goods as [(typeof MARKET.goods)[0], (typeof MARKET.goods)[0]];
const MERCHANTS = 3;
/** Neighbours enough for every merchant to have his next customer at once. */
const CROWD = 30;
/** Units that come to the shelf one at a time, and the longest one of them may wait for a merchant. */
const UNITS_ONE_BY_ONE = 10;
const ONE_DEAL_TICKS = 40 * TICKS_PER_SECOND;
/** A minute, below which a merchant with no customer is not waiting long. */
const LONG_WAIT_TICKS = 60 * TICKS_PER_SECOND;
/** A loaf of the fixture's bakery, long enough that its craftsman is at his bench whenever a merchant comes. */
const LONG_CRAFT_TICKS = 1000;
/** Ticks in which a staffed market strikes a handful of deals. */
const TRADING_TICKS = 3000;

/** A hall with its door in its south wall and one stall before it, two nodes wide: open ground lies between. */
const STALL = [
  { dx: 1, dy: 5 },
  { dx: 2, dy: 5 },
];
const STALL_FOOTPRINT = {
  blocked: [...[0, 1, 2, 3, 4].flatMap((dx) => [-4, -3, -2, -1, 0, 1].map((dy) => ({ dx, dy }))), ...STALL],
  door: { dx: 0, dy: 2 },
  // The nodes round the walls, as the pack's houses have them.
  workArea: Object.entries({ 2: [-1, 1, 2, 3, 4], 4: [1, 2, 3], 5: [0, 3], 6: [1, 2, 3] }).flatMap(
    ([dy, row]) => row.map((dx) => ({ dx, dy: Number(dy) })),
  ),
};

function marketContent(footprint?: typeof STALL_FOOTPRINT): ContentSet {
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

interface Town {
  readonly sim: Simulation;
  readonly bazaar: Entity;
  readonly warehouse: Entity;
  readonly merchants: readonly Entity[];
}

function owned(sim: Simulation, e: Entity): Entity {
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

function town({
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

function order({ sim, bazaar }: Town, goodType: number, deal: 'sell' | 'buy' | 'none'): void {
  sim.enqueue(playerCommand(PLAYER, { kind: 'setMarketDeal', building: bazaar, goodType, deal }));
  sim.step();
}

const unitsIn = (sim: Simulation, store: Entity, goodType: number): number =>
  sim.world.get(store, Stockpile).amounts.get(goodType) ?? 0;
const tradeValueOf = ({ sim, bazaar }: Town): number => sim.world.tryGet(bazaar, MarketTrade)?.value ?? 0;
const withMerchant = (sim: Simulation, neighbour: Entity): boolean => {
  const chat = sim.world.tryGet(neighbour, Chat);
  return chat !== undefined && !chat.seeker && isMerchantChat(chat.kind);
};
const glutOf = ({ sim }: Town, goodType: number): number => marketGlutOf(sim.world, PLAYER, goodType);

describe('market prices', () => {
  it('halve once the depth of the market has been sold to it, and double once half of it is bought', () => {
    const depth = WOOD_TRADE.depth * GLUT_PER_UNIT;
    expect(marketSellPrice(WOOD_TRADE, 0)).toBe(WOOD_TRADE.value);
    expect(marketSellPrice(WOOD_TRADE, depth)).toBe(WOOD_TRADE.value / 2);
    expect(marketPricePct(DEAR_TRADE, -depth / 2)).toBe(200);
    expect(marketBuyPrice(MARKET, DEAR_TRADE, 0)).toBe(150);
  });

  it('never earn on a good bought and sold straight back', () => {
    const dearest = -(DEAR_TRADE.depth * GLUT_PER_UNIT) / 2;
    expect(marketBuys(MARKET, DEAR_TRADE, dearest)).toBe(true);
    expect(marketBuys(MARKET, DEAR_TRADE, dearest - GLUT_PER_UNIT)).toBe(false);
    for (let glut = dearest; glut <= 30 * GLUT_PER_UNIT; glut += GLUT_PER_UNIT)
      expect(marketBuyPrice(MARKET, DEAR_TRADE, glut)).toBeGreaterThan(
        marketSellPrice(DEAR_TRADE, glut - GLUT_PER_UNIT),
      );
  });
});

describe('setMarketDeal', () => {
  it('takes no sale of a good that may only be bought', () => {
    const place = town();
    order(place, PLANK, 'sell');
    expect(place.sim.world.has(place.bazaar, MarketTrade)).toBe(false);
    order(place, PLANK, 'buy');
    order(place, PLANK, 'sell');
    expect(place.sim.world.get(place.bazaar, MarketTrade).deals).toEqual([{ goodType: PLANK, deal: 'buy' }]);
  });

  it('takes only a good the house trades, in a house that runs a market', () => {
    const place = town();
    order(place, OPERATOR + 1000, 'sell');
    place.sim.enqueue(
      playerCommand(PLAYER, {
        kind: 'setMarketDeal',
        building: place.warehouse,
        goodType: WOOD,
        deal: 'sell',
      }),
    );
    place.sim.step();
    expect(place.sim.world.has(place.bazaar, MarketTrade)).toBe(false);
    expect(place.sim.world.has(place.warehouse, MarketTrade)).toBe(false);
    order(place, WOOD, 'sell');
    order(place, WOOD, 'buy');
    expect(place.sim.world.get(place.bazaar, MarketTrade).deals).toEqual([{ goodType: WOOD, deal: 'buy' }]);
    order(place, WOOD, 'none');
    expect(place.sim.world.get(place.bazaar, MarketTrade).deals).toEqual([]);
  });
});

describe('a staffed market', () => {
  it('sells what the carrier hauls in and has what it bought carried out', () => {
    const place = town({ merchants: 2, wood: 60 });
    for (let i = 0; i < 3; i++)
      owned(place.sim, settlerAt(place.sim, MARKET_X + 2 + i, MARKET_Y + 1, OPERATOR));
    order(place, WOOD, 'sell');
    order(place, DEAR, 'buy');
    place.sim.run(4 * TRADING_TICKS);
    const { sim, warehouse } = place;
    expect(unitsIn(sim, warehouse, WOOD)).toBeLessThan(60);
    expect(unitsIn(sim, warehouse, DEAR)).toBeGreaterThan(0);
    expect(glutOf(place, WOOD)).toBeGreaterThan(0);
    expect(glutOf(place, DEAR)).toBeLessThan(0);
  });

  it('counts what it sold and bought over the whole game, which outlasts the house', () => {
    const place = town({ porter: false, shelf: SHELF });
    const { sim, bazaar } = place;
    const turnover = () => marketTurnoverView(sim.snapshot(), PLAYER);
    expect(turnover()).toEqual({ sell: new Map(), buy: new Map() });
    order(place, WOOD, 'sell');
    order(place, DEAR, 'buy');
    sim.world.mut(bazaar, MarketTrade).value = MARKET.purse / 2;
    sim.run(TRADING_TICKS);
    const { sell, buy } = turnover();
    const ledger = sim.playerLedger(PLAYER);
    expect([...sell.keys(), ...buy.keys()]).toEqual([WOOD, DEAR]);
    expect(sell.get(WOOD)?.units).toBe(ledger.goodsTradedOut.get(WOOD));
    expect(buy.get(DEAR)?.units).toBe(ledger.goodsTradedIn.get(DEAR));
    expect(sell.get(WOOD)?.value).toBeLessThanOrEqual((sell.get(WOOD)?.units ?? 0) * WOOD_TRADE.value);
    expect(buy.get(DEAR)?.value).toBeGreaterThanOrEqual(
      (buy.get(DEAR)?.units ?? 0) * marketBuyPrice(MARKET, DEAR_TRADE, 0),
    );
    sim.world.destroy(bazaar);
    expect(turnover()).toEqual({ sell, buy });
  });

  it('stops selling at the floor price and takes it up again once the price has recovered', () => {
    const place = town({ porter: false, shelf: SHELF });
    order(place, WOOD, 'sell');
    writeMarketGlut(place.sim.world, PLAYER, WOOD, 30 * GLUT_PER_UNIT);
    place.sim.run(TRADING_TICKS / 10);
    expect(unitsIn(place.sim, place.bazaar, WOOD)).toBe(SHELF);
    place.sim.run(4 * TRADING_TICKS);
    expect(unitsIn(place.sim, place.bazaar, WOOD)).toBeLessThan(SHELF);
  });

  it('stops selling once the house holds all the trade value it may', () => {
    const place = town({ porter: false, shelf: SHELF });
    order(place, WOOD, 'sell');
    place.sim.world.mut(place.bazaar, MarketTrade).value = MARKET.purse;
    place.sim.run(TRADING_TICKS);
    expect(unitsIn(place.sim, place.bazaar, WOOD)).toBe(SHELF);
  });

  it('leaves the owner’s storage minimum in the stores', () => {
    const place = town({ wood: 12 });
    place.sim.enqueueSetup({ kind: 'setStorageMinimum', player: PLAYER, goodType: WOOD, amount: 8 });
    order(place, WOOD, 'sell');
    place.sim.run(4 * TRADING_TICKS);
    expect(unitsIn(place.sim, place.warehouse, WOOD)).toBe(8);
  });

  it('carries out what is left of a good taken off sale', () => {
    const place = town({ merchants: 0, shelf: SHELF });
    order(place, WOOD, 'sell');
    place.sim.run(TRADING_TICKS / 10);
    expect(unitsIn(place.sim, place.bazaar, WOOD)).toBe(SHELF);
    order(place, WOOD, 'none');
    place.sim.run(2 * TRADING_TICKS);
    expect(unitsIn(place.sim, place.bazaar, WOOD)).toBe(0);
    expect(unitsIn(place.sim, place.warehouse, WOOD)).toBe(SHELF);
  });

  it('counts a load on its way again once its good is back on sale', () => {
    const place = town({ merchants: MERCHANTS, porter: false, wood: 60 });
    const { sim, bazaar, merchants } = place;
    const inbound = () => {
      const workforce = workshopWorkforce(sim.world, ctxOf(sim));
      workforce.shelveInbound(bazaar);
      return workforce.incomingOf(bazaar, WOOD);
    };
    const setWood = (deal: 'sell' | 'none') =>
      setMarketDeal(sim.world, ctxOf(sim), { kind: 'setMarketDeal', building: bazaar, goodType: WOOD, deal });
    const fetching = () => merchants.some((e) => sim.world.tryGet(e, SupplyRun)?.goodType === WOOD);
    order(place, WOOD, 'sell');
    for (let t = 0; t < TRADING_TICKS && !fetching(); t++) sim.step();
    expect(fetching()).toBe(true);
    const underway = inbound();
    expect(underway).toBeGreaterThan(0);
    // The good back on sale before the carrying merchant's own state changes, as between two of his steps.
    setWood('none');
    expect(inbound()).toBe(0);
    setWood('sell');
    expect(inbound()).toBe(underway);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('has a merchant clear a full shelf of what it buys when it has no carrier', () => {
    const place = town({ porter: false, wood: 60 });
    const { sim, bazaar, warehouse } = place;
    order(place, WOOD, 'sell');
    order(place, DEAR, 'buy');
    sim.world.mut(bazaar, MarketTrade).value = MARKET.purse;
    setStockAmount(sim.world, bazaar, DEAR, SHELF);
    for (let t = 0; t < TRADING_TICKS && unitsIn(sim, bazaar, DEAR) === SHELF; t++) sim.step();
    expect(unitsIn(sim, bazaar, DEAR)).toBeLessThan(SHELF);
    expect(unitsIn(sim, warehouse, WOOD)).toBe(60);
  });

  it('keeps the food on sale from the hungry and shares the food it bought', () => {
    const place = town({ merchants: 0, porter: false });
    const { sim, bazaar } = place;
    setStockAmount(sim.world, bazaar, FOOD, SHELF);
    const feeds = () => foodSourcesOf(sim.world, sim.content).candidates.includes(bazaar);
    expect(feeds()).toBe(true);
    order(place, FOOD, 'sell');
    expect(feeds()).toBe(false);
    order(place, FOOD, 'buy');
    expect(feeds()).toBe(true);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('keeps the wares on sale from the housewives and shares those off sale', () => {
    const place = town({ merchants: 0, porter: false });
    const { sim, bazaar } = place;
    setStockAmount(sim.world, bazaar, DEAR, SHELF);
    const lends = () => qualitySources(sim.world, sim.content).list().includes(bazaar);
    expect(lends()).toBe(true);
    order(place, DEAR, 'sell');
    expect(lends()).toBe(false);
    order(place, DEAR, 'none');
    expect(lends()).toBe(true);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('sells nothing out of a storehouse an ally shares', () => {
    const place = town({ merchants: 2, wood: 60 });
    const { sim, warehouse } = place;
    sim.world.mut(warehouse, Owner).player = ALLY;
    sim.world.add(warehouse, StoreSharing, { by: ALLY, players: playerBit(PLAYER) });
    order(place, WOOD, 'sell');
    sim.run(TRADING_TICKS);
    expect(unitsIn(sim, warehouse, WOOD)).toBe(60);
  });

  it('trades nothing without orders and saves up the trade value of its talks', () => {
    const place = town({ merchants: 2, wood: 20 });
    owned(place.sim, settlerAt(place.sim, MARKET_X + 3, MARKET_Y + 2, OPERATOR));
    place.sim.run(TRADING_TICKS);
    expect(unitsIn(place.sim, place.warehouse, WOOD)).toBe(20);
    expect(tradeValueOf(place)).toBeGreaterThanOrEqual(MARKET.talkValue);
    expect(place.sim.world.get(place.bazaar, MarketTrade).deals).toEqual([]);
  });
});

describe('a merchant', () => {
  it('sees to a deal inside after his talk with a lonely neighbour, whose company the round restores', () => {
    const place = town({ porter: false, shelf: SHELF });
    const { sim } = place;
    expect(needsEnabled(sim.world)).toBe(true);
    const neighbour = owned(sim, settlerAt(sim, MARKET_X + 3, MARKET_Y, OPERATOR));
    sim.world.mut(neighbour, SettlerNeeds).enjoyment = fx.div(fx.fromInt(2), fx.fromInt(5));
    sim.world.add(neighbour, IdleSince, { since: sim.tick });
    order(place, WOOD, 'sell');
    const [merchant] = place.merchants as [Entity];
    let met = false;
    while (tradeValueOf(place) === 0 && sim.tick < TRADING_TICKS) {
      sim.step();
      met ||= sim.world.tryGet(neighbour, Chat)?.kind === 'deal';
    }
    expect(met).toBe(true);
    // The talk itself sells nothing.
    expect(tradeValueOf(place)).toBe(MARKET.talkValue);
    expect(unitsIn(sim, place.bazaar, WOOD)).toBe(SHELF);
    let worked = 0;
    while (unitsIn(sim, place.bazaar, WOOD) === SHELF && sim.tick < TRADING_TICKS) {
      sim.step();
      if (sim.world.tryGet(merchant, CurrentAtomic)?.effect.kind !== 'marketDeal') continue;
      expect(sim.world.tryGet(merchant, Resting)?.at).toBe(place.bazaar);
      worked++;
    }
    expect(worked).toBeGreaterThanOrEqual(MARKET.dealSeconds * TICKS_PER_SECOND - 1);
    expect(tradeValueOf(place)).toBe(WOOD_TRADE.value + MARKET.talkValue);
  });

  it('holds nobody long and leaves each neighbour alone for a while after a talk', () => {
    const place = town({ merchants: MERCHANTS, porter: false, shelf: SHELF });
    const { sim } = place;
    const neighbour = owned(sim, settlerAt(sim, MARKET_X + 3, MARKET_Y, OPERATOR));
    order(place, WOOD, 'sell');
    const stops: number[] = [];
    let before = withMerchant(sim, neighbour);
    for (let t = 0; t < 3 * VISIT_IDLE_REST_TICKS; t++) {
      sim.step();
      const now = withMerchant(sim, neighbour);
      if (now && !before) stops.push(t);
      const talk = now ? sim.world.tryGet(neighbour, CurrentAtomic) : undefined;
      if (talk?.atomicId === LISTEN_ATOMIC_ID) expect(talk.duration).toBeLessThanOrEqual(DEAL_TALK_TICKS);
      before = now;
    }
    expect(stops.length).toBeGreaterThan(1);
    stops.slice(1).forEach((at, i) => {
      expect(at - (stops[i] ?? at)).toBeGreaterThanOrEqual(VISIT_IDLE_REST_TICKS);
    });
  });

  it('waits long for a customer before he sees to the next deal without a talk', () => {
    const place = town({ porter: false, shelf: SHELF });
    order(place, WOOD, 'sell');
    const deals: number[] = [];
    let value = 0;
    for (let t = 0; t < TRADING_TICKS; t++) {
      place.sim.step();
      if (tradeValueOf(place) !== value) deals.push(t);
      value = tradeValueOf(place);
    }
    expect(deals.length).toBeGreaterThan(1);
    expect((deals[1] ?? 0) - (deals[0] ?? 0)).toBeGreaterThanOrEqual(LONG_WAIT_TICKS);
  });

  it('sees to a deal when nobody is near', () => {
    const place = town({ porter: false, shelf: 1 });
    order(place, WOOD, 'sell');
    const [merchant] = place.merchants as [Entity];
    let alone = false;
    for (let t = 0; t < TRADING_TICKS && tradeValueOf(place) === 0; t++) {
      place.sim.step();
      alone ||= place.sim.world.tryGet(merchant, CurrentAtomic)?.effect.kind === 'marketDeal';
    }
    expect(alone).toBe(true);
    expect(tradeValueOf(place)).toBe(WOOD_TRADE.value);
  });

  it('does not wait for colleagues who talk in turn to sell the only unit on the shelf', () => {
    const place = town({ merchants: MERCHANTS, porter: false, shelf: 1 });
    const { sim, bazaar } = place;
    for (let i = 0; i < CROWD; i++) owned(sim, settlerAt(sim, i % MAP_WIDTH, MARKET_Y + 1, OPERATOR));
    order(place, WOOD, 'sell');
    for (let sold = 0; sold < UNITS_ONE_BY_ONE; sold++) {
      const from = sim.tick;
      while (unitsIn(sim, bazaar, WOOD) > 0 && sim.tick - from < ONE_DEAL_TICKS) sim.step();
      expect(unitsIn(sim, bazaar, WOOD), `unit ${sold}`).toBe(0);
      setStockAmount(sim.world, bazaar, WOOD, 1);
    }
  });

  it('sees to several deals at a visit while his colleagues talk on, one merchant at a time', () => {
    const place = town({ merchants: MERCHANTS, porter: false, shelf: SHELF });
    const { sim, bazaar, merchants } = place;
    for (let i = 0; i < CROWD; i++) owned(sim, settlerAt(sim, i % MAP_WIDTH, MARKET_Y + 1, OPERATOR));
    order(place, WOOD, 'sell');
    const inside = new Set<Entity>();
    let visits = 0;
    let sold = 0;
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      const working = merchants.filter(
        (e) => sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'marketDeal',
      );
      expect(working.length).toBeLessThanOrEqual(1);
      for (const e of working) if (!inside.has(e)) visits++;
      for (const e of merchants) if (!sim.world.has(e, Resting)) inside.delete(e);
      for (const e of working) inside.add(e);
      sold += SHELF - unitsIn(sim, bazaar, WOOD);
      setStockAmount(sim.world, bazaar, WOOD, SHELF);
      writeMarketGlut(sim.world, PLAYER, WOOD, 0);
      sim.world.mut(bazaar, MarketTrade).value = 0;
    }
    expect(visits).toBeGreaterThan(1);
    expect(sold).toBeGreaterThan(2 * visits);
  });

  it('leaves the deals to the colleague by the stalls who is nearest to the door, unless they pile up', () => {
    const { sim, bazaar } = town({ merchants: 0, porter: false });
    const ctx = ctxOf(sim);
    const { terrain } = ctx;
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    const door = interactionCell(sim.world, ctx, terrain, bazaar);
    const at = terrain.coordsOf(door);
    const postAt = (nodes: number) => {
      const e = owned(sim, settlerAt(sim, 0, 0, TRADER, bazaar));
      const p = sim.world.mut(e, Position);
      Object.assign(p, positionOfNode(at.x + nodes, at.y));
      return e;
    };
    const near = postAt(2);
    const far = postAt(12);
    const isNext = (e: Entity, overdue = false) =>
      isNextAtDeals(sim.world, terrain, bazaar, e, door, overdue);
    expect([isNext(near), isNext(far)]).toEqual([true, false]);
    expect(isNext(far, true)).toBe(false);
    const customer = owned(sim, settlerAt(sim, 0, 0, OPERATOR));
    sim.world.add(near, Chat, {
      partner: customer,
      seeker: true,
      talking: false,
      speaks: true,
      kind: 'visit',
    });
    expect([isNext(far), isNext(far, true)]).toEqual([false, true]);
    sim.world.remove(near, Chat);
    sim.world.add(near, Carrying, { goodType: WOOD, amount: 1 });
    expect(isNext(far)).toBe(true);
    sim.world.remove(near, Carrying);
    sim.world.add(near, MoveGoal, { cell: door });
    expect(isNext(far, true)).toBe(false);
    // On his way to carry goods out of the house he is at other work.
    sim.world.add(near, PickupClaim, { source: bazaar, goodType: WOOD, amount: 1 });
    expect(isNext(far)).toBe(true);
  });

  it('trades on with a merchant cut off from the door by water', () => {
    const WATER_COLUMN = MARKET_X + 2;
    const place = town({
      porter: false,
      shelf: SHELF,
      map: waterColumnMap(MAP_WIDTH, MAP_HEIGHT, WATER_COLUMN),
    });
    const { sim, bazaar, merchants } = place;
    const [free] = merchants as [Entity];
    const cutOff = owned(sim, settlerAt(sim, WATER_COLUMN + 1, MARKET_Y, TRADER, bazaar));
    Object.assign(sim.world.mut(free, Position), positionOfNode(0, 2 * MARKET_Y));
    for (let i = 0; i < 4; i++) owned(sim, settlerAt(sim, i, 0, OPERATOR));
    order(place, WOOD, 'sell');
    sim.run(2 * TRADING_TICKS);
    expect(sim.world.has(cutOff, Stranded)).toBe(true);
    expect(unitsIn(sim, bazaar, WOOD)).toBeLessThan(SHELF / 2);
  });

  it('strikes two deals at once when practised, and keeps the right to the second while it finds none', () => {
    const place = town({ porter: false, shelf: 1 });
    const { sim, bazaar } = place;
    const [merchant] = place.merchants as [Entity];
    setTrackXp(sim.world, merchant, TRADER_TRACK, FULL_TRADE_XP);
    keepCredit(sim.world, merchant, 'trips', PAIR_EARNED);
    order(place, WOOD, 'sell');
    const soldAtOnce = (): number => {
      const before = unitsIn(sim, bazaar, WOOD);
      for (let t = 0; t < TRADING_TICKS && unitsIn(sim, bazaar, WOOD) === before; t++) sim.step();
      return before - unitsIn(sim, bazaar, WOOD);
    };
    expect(soldAtOnce()).toBe(1);
    setStockAmount(sim.world, bazaar, WOOD, 4);
    expect([soldAtOnce(), soldAtOnce()]).toEqual([2, 2]);
  });

  it('gives up his trade route when he is posted', () => {
    const place = town({ merchants: 0 });
    const { sim, bazaar, warehouse } = place;
    const trader = owned(sim, settlerAt(sim, 2, MARKET_Y, TRADER));
    sim.enqueue(playerCommand(PLAYER, { kind: 'attachTradeHouse', entity: trader, house: warehouse }));
    sim.step();
    expect(sim.world.has(trader, TradeRoute)).toBe(true);
    bindEmployment(sim.world, ctxOf(sim), trader, bazaar);
    expect(sim.world.has(trader, TradeRoute)).toBe(false);
    sim.enqueue(playerCommand(PLAYER, { kind: 'attachTradeHouse', entity: trader, house: warehouse }));
    sim.step();
    expect(sim.world.has(trader, TradeRoute)).toBe(false);
  });
});

describe('a market with nothing to sell', () => {
  /** The ground round the fixture's door its merchants stroll on, and a customer beside one of them. */
  const AT_STALLS_NODES = 5;
  const offDoor = ({ sim, bazaar }: Town, e: Entity): number => {
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    const [a, b] = [bazaar, e].map((at) => terrain.coordsOf(entityNode(sim.world, terrain, at)));
    return a === undefined || b === undefined ? 0 : hexDistanceBetween(a.x, a.y, b.x, b.y);
  };

  it('has somebody at leisure come to its merchant and saves the trade value of the talk for a purchase', () => {
    const place = town({ porter: false });
    const { sim, merchants } = place;
    const [merchant] = merchants as [Entity];
    const idler = owned(sim, settlerAt(sim, FAR, MARKET_Y, OPERATOR));
    expect(offDoor(place, idler)).toBeGreaterThan(AT_STALLS_NODES);
    order(place, PLANK, 'buy');
    let talkedAt: number | undefined;
    for (let t = 0; t < TRADING_TICKS && tradeValueOf(place) === 0; t++) {
      sim.step();
      expect(offDoor(place, merchant), 'the merchant stays by his stalls').toBeLessThanOrEqual(
        AT_STALLS_NODES,
      );
      if (sim.world.tryGet(idler, Chat)?.talking === true) talkedAt ??= offDoor(place, idler);
    }
    expect(tradeValueOf(place)).toBe(MARKET.talkValue);
    expect(talkedAt).toBeLessThanOrEqual(AT_STALLS_NODES);
  });

  it('keeps its merchants strolling in front of the house, each on a stretch of his own', () => {
    const place = town({ merchants: MERCHANTS, porter: false });
    const { sim, bazaar, merchants } = place;
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    sim.run(TRADING_TICKS / 10);
    const spots = merchants.map(() => new Set<number>());
    for (let t = 0; t < TRADING_TICKS / 2; t++) {
      sim.step();
      merchants.forEach((e, i) => {
        if (sim.world.has(e, CurrentAtomic) || sim.world.has(e, Chat) || sim.world.has(e, MoveGoal)) return;
        spots[i]?.add(entityNode(sim.world, terrain, e));
      });
    }
    const door = terrain.yOf(entityNode(sim.world, terrain, bazaar));
    for (const own of spots) {
      expect(own.size).toBeGreaterThan(1);
      for (const node of own) expect(terrain.yOf(node as NodeId)).toBeGreaterThan(door);
    }
    const all = spots.flatMap((own) => [...own]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('has its merchant talk from behind the stall with customers before it', () => {
    const place = town({
      porter: false,
      map: grassMap(MAP_WIDTH, 2 * MAP_HEIGHT),
      content: marketContent(STALL_FOOTPRINT),
    });
    const { sim, bazaar, merchants } = place;
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    for (let i = 0; i < 8; i++) owned(sim, settlerAt(sim, MARKET_X + 4 + i, MARKET_Y + 4, OPERATOR));
    order(place, PLANK, 'buy');
    const [stallRow = 0] = STALL.map(({ dy }) => terrain.yOf(entityNode(sim.world, terrain, bazaar)) + dy);
    const rowOf = (e: Entity): number => terrain.yOf(entityNode(sim.world, terrain, e));
    let deals = 0;
    for (let t = 0; t < 4 * TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants) {
        const chat = sim.world.tryGet(e, Chat);
        if (chat?.kind !== 'deal' || !chat.talking) continue;
        deals++;
        expect(rowOf(e)).toBeLessThan(stallRow);
        expect(rowOf(chat.partner)).toBeGreaterThan(stallRow);
      }
    }
    expect(deals).toBeGreaterThan(0);
  });

  it('sees an idle customer off to where he came from once the talk is over', () => {
    const place = town({ porter: false });
    const { sim } = place;
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    const idler = owned(sim, settlerAt(sim, FAR, MARKET_Y, OPERATOR));
    const from = entityNode(sim.world, terrain, idler);
    order(place, PLANK, 'buy');
    runToTalk(place, idler, 'deal');
    sim.run(VISIT_IDLE_REST_TICKS / 2);
    expect(entityNode(sim.world, terrain, idler)).toBe(from);
  });

  it('buys with gossip alone', () => {
    const place = town({ merchants: MERCHANTS, porter: false });
    const { sim, bazaar } = place;
    for (let i = 0; i < 8; i++) owned(sim, settlerAt(sim, MARKET_X + 2 + i, MARKET_Y + 2, OPERATOR));
    order(place, PLANK, 'buy');
    for (let t = 0; t < 4 * TRADING_TICKS && unitsIn(sim, bazaar, PLANK) === 0; t++) sim.step();
    expect(unitsIn(sim, bazaar, PLANK)).toBeGreaterThan(0);
  });

  /** A craftsman at a long piece of work in his workshop, a walk from the stalls. */
  function benchWorker(place: Town): { workshop: Entity; craftsman: Entity } {
    const { sim } = place;
    const workshop = owned(sim, buildingAt(sim, BAKERY, MARKET_X + 6, MARKET_Y, [[WATER, 5]]));
    const craftsman = owned(sim, settlerAt(sim, MARKET_X + 6, MARKET_Y, OPERATOR, workshop));
    for (let t = 0; t < TRADING_TICKS && !sim.world.has(craftsman, Resting); t++) sim.step();
    expect(sim.world.get(craftsman, Resting).at).toBe(workshop);
    return { workshop, craftsman };
  }
  /** Run until a merchant's talk with `customer` is at `stage`. */
  function runToTalk({ sim }: Town, customer: Entity, stage: 'visit' | 'deal'): void {
    for (let t = 0; t < TRADING_TICKS && sim.world.tryGet(customer, Chat)?.kind !== stage; t++) sim.step();
    expect(sim.world.get(customer, Chat).kind).toBe(stage);
  }

  it('calls a craftsman from his bench, whose batch waits for him, and lets him go back to it', () => {
    const place = town({ porter: false });
    const { sim } = place;
    const { workshop, craftsman } = benchWorker(place);
    order(place, PLANK, 'buy');
    for (let t = 0; t < TRADING_TICKS && tradeValueOf(place) === 0; t++) sim.step();
    expect(tradeValueOf(place)).toBe(MARKET.talkValue);
    for (let t = 0; t < TRADING_TICKS && !sim.world.has(craftsman, Resting); t++) sim.step();
    expect(sim.world.get(craftsman, Resting).at).toBe(workshop);
    expect(sim.world.verifyCaches()).toEqual([]);
  });

  it('calls no craftsman from his bench once it holds all it may, short of company as he may be', () => {
    const place = town({ porter: false });
    const { sim } = place;
    sim.world.add(place.bazaar, MarketTrade, { deals: [], value: MARKET.purse, agreed: 0 });
    const { craftsman } = benchWorker(place);
    sim.world.mut(craftsman, SettlerNeeds).enjoyment = fx.div(fx.fromInt(2), fx.fromInt(5));
    for (let t = 0; t < TRADING_TICKS / 10; t++) {
      sim.step();
      expect(withMerchant(sim, craftsman)).toBe(false);
    }
  });

  it('has people at work come to its merchants round water', () => {
    const WATER_COLUMN = 11;
    const FORD_ROW = 2;
    const place = town({ porter: false, map: waterColumnMap(MAP_WIDTH, MAP_HEIGHT, WATER_COLUMN, FORD_ROW) });
    const { sim } = place;
    const { craftsman } = benchWorker(place);
    order(place, PLANK, 'buy');
    for (let t = 0; t < TRADING_TICKS && tradeValueOf(place) === 0; t++) {
      sim.step();
      expect(sim.world.has(craftsman, Stranded)).toBe(false);
    }
    expect(tradeValueOf(place)).toBe(MARKET.talkValue);
  });

  it.each(['visit', 'deal'] as const)(
    'lets a customer go when his merchant is posted elsewhere at the %s',
    (stage) => {
      const place = town({ porter: false });
      const { sim, merchants, warehouse } = place;
      const [merchant] = merchants as [Entity];
      const { craftsman } = benchWorker(place);
      order(place, PLANK, 'buy');
      runToTalk(place, craftsman, stage);
      sim.world.mut(merchant, JobAssignment).workplace = warehouse;
      sim.step();
      expect(sim.world.has(craftsman, Chat)).toBe(false);
      expect(tradeValueOf(place)).toBe(0);
    },
  );

  it('leaves alone a man a script keeps on his spot, chatting to a neighbour or not', () => {
    const place = town({ porter: false });
    const { sim } = place;
    const guard = owned(sim, settlerAt(sim, FAR, MARKET_Y, OPERATOR));
    const neighbour = owned(sim, settlerAt(sim, FAR + 1, MARKET_Y, OPERATOR));
    // Just back from a merchant, so he stays and chats with the man.
    sim.world.add(neighbour, VisitRest, { until: 2 * TRADING_TICKS });
    stampMissionBehaviour(sim.world, guard, MISSION_BEHAVIOUR.DOES_NOT_WORK);
    order(place, PLANK, 'buy');
    let chatted = false;
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      chatted ||= sim.world.has(guard, Chat);
      expect(withMerchant(sim, guard)).toBe(false);
    }
    expect(chatted).toBe(true);
  });

  it('calls nobody from whose post it is too far to walk back', () => {
    const LONG_WAY = 50;
    const place = town({ porter: false, map: grassMap(LONG_WAY, MAP_HEIGHT) });
    const { sim } = place;
    const workshop = owned(sim, buildingAt(sim, BAKERY, LONG_WAY - 6, MARKET_Y, []));
    const posted = owned(sim, settlerAt(sim, FAR, MARKET_Y, OPERATOR, workshop));
    order(place, PLANK, 'buy');
    for (let t = 0; t < TRADING_TICKS / 4; t++) {
      sim.step();
      expect(withMerchant(sim, posted)).toBe(false);
    }
  });

  it.each([
    ['through the ground in front of it', MARKET_Y + 2],
    ['right before its door', MARKET_Y + 1],
  ])('trades on its own side of a bar %s, open only far away', (_, row) => {
    const WIDE = 60;
    const place = town({
      merchants: MERCHANTS,
      porter: false,
      map: waterRowMap(WIDE, 2 * MAP_HEIGHT, row, 2),
    });
    const { sim, merchants } = place;
    for (let i = 0; i < 4; i++) owned(sim, settlerAt(sim, FAR - i, 0, OPERATOR));
    order(place, PLANK, 'buy');
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants) {
        expect(sim.world.has(e, Stranded)).toBe(false);
        expect(offDoor(place, e)).toBeLessThanOrEqual(2 * AT_STALLS_NODES);
      }
    }
    expect(tradeValueOf(place)).toBeGreaterThanOrEqual(4 * MARKET.talkValue);
  });

  it('trades nowhere but by the house when people crowd all the ground in front of it', () => {
    const place = town({ merchants: MERCHANTS, wood: 60 });
    const { sim, merchants } = place;
    for (let x = MARKET_X - 3; x <= MARKET_X + 3; x++)
      for (let y = MARKET_Y; y < MAP_HEIGHT; y++) {
        const parked = owned(sim, settlerAt(sim, x, y, OPERATOR));
        stampMissionBehaviour(sim.world, parked, MISSION_BEHAVIOUR.DOES_NOT_WORK);
      }
    for (let i = 0; i < 6; i++) owned(sim, settlerAt(sim, FAR - i, MARKET_Y, OPERATOR));
    order(place, WOOD, 'sell');
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants)
        if (sim.world.tryGet(e, Chat)?.kind === 'deal')
          expect(offDoor(place, e)).toBeLessThanOrEqual(2 * AT_STALLS_NODES);
    }
  });

  it('earns no more than it may hold', () => {
    const place = town({ merchants: MERCHANTS, porter: false });
    const { sim, bazaar } = place;
    for (let i = 0; i < 4; i++) owned(sim, settlerAt(sim, MARKET_X + 2 + i, MARKET_Y + 2, OPERATOR));
    order(place, PLANK, 'buy');
    setStockAmount(sim.world, bazaar, PLANK, SHELF);
    sim.world.mut(bazaar, MarketTrade).value = MARKET.purse - 1;
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      expect(tradeValueOf(place)).toBeLessThanOrEqual(MARKET.purse);
    }
  });
});

describe('a cart offered to a merchant', () => {
  it('leaves him at his stall, where a trader with no post would pull it', () => {
    const place = town({ merchants: 1 });
    const { sim, bazaar, merchants } = place;
    const [merchant] = merchants as [Entity];
    const trader = owned(sim, settlerAt(sim, 2, MARKET_Y, TRADER));
    const cart = createVehicle(sim.world, ctxOf(sim), {
      vehicleType: HANDCART,
      x: 2 * MARKET_X,
      y: 0,
      tribe: sim.world.get(merchant, Settler).tribe,
      owner: PLAYER,
    });
    if (cart === null) throw new Error('no handcart in the fixture');
    expect(sim.canAttachToVehicle(trader, cart)).toBe(true);
    expect(sim.canAttachToVehicle(merchant, cart)).toBe(false);
    sim.enqueue(playerCommand(PLAYER, { kind: 'attachToVehicle', entity: merchant, vehicle: cart }));
    sim.step();
    expect(sim.world.has(merchant, Rider)).toBe(false);
    expect(sim.world.get(merchant, JobAssignment).workplace).toBe(bazaar);
  });
});

describe('the status of a merchant', () => {
  it('tells a full purse from a wait for goods or prices', () => {
    const place = town({ porter: false, shelf: SHELF });
    const { sim, bazaar, merchants } = place;
    const [merchant] = merchants as [Entity];
    expect(sim.workStatus(merchant)).toBeUndefined();
    sim.world.add(bazaar, MarketTrade, { deals: [], value: MARKET.purse, agreed: 0 });
    expect(sim.workStatus(merchant)).toEqual({ kind: 'marketNoOrders' });
    order(place, WOOD, 'sell');
    expect(sim.workStatus(merchant)).toEqual({ kind: 'marketPurseFull' });
    setStockAmount(sim.world, bazaar, WOOD, 0);
    expect(sim.workStatus(merchant)).toEqual({ kind: 'marketQuiet' });
  });
});

describe('the price of a good', () => {
  it('is back at rest once a player leaves the market alone', () => {
    const place = town({ merchants: 0 });
    writeMarketGlut(place.sim.world, PLAYER, WOOD, 3 * GLUT_PER_UNIT);
    place.sim.run(TRADING_TICKS);
    const later = glutOf(place, WOOD);
    expect(later).toBeGreaterThan(0);
    expect(later).toBeLessThan(3 * GLUT_PER_UNIT);
  });
});

it('survives a save in the middle of trade', () => {
  const place = town({ merchants: MERCHANTS, wood: 40 });
  const { sim } = place;
  const idlers = [0, 1, 2, 3].map((i) => owned(sim, settlerAt(sim, FAR - i, MARKET_Y + 1, OPERATOR)));
  order(place, WOOD, 'sell');
  order(place, DEAR, 'buy');
  const isUnderWay = (e: Entity): boolean =>
    sim.world.tryGet(e, Chat)?.kind === 'visit' && sim.world.tryGet(e, VisitRest)?.from !== undefined;
  for (let t = 0; t < TRADING_TICKS && !idlers.some(isUnderWay); t++) sim.step();
  expect(idlers.some(isUnderWay)).toBe(true);
  const saved = parseSaveGame(JSON.parse(serializeSaveGame(exportSaveGame(place.sim))));
  const restored = restoreSimulation(saved, {
    content: marketContent(),
    map: grassMap(MAP_WIDTH, MAP_HEIGHT),
  });
  place.sim.run(TRADING_TICKS);
  restored.run(TRADING_TICKS);
  expect(restored.hashState()).toBe(place.sim.hashState());
});
