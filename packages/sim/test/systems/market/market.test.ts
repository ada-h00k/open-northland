import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Chat,
  CurrentAtomic,
  GLUT_PER_UNIT,
  JobAssignment,
  LISTEN_ATOMIC_ID,
  MarketTrade,
  marketGlutOf,
  needsEnabled,
  Owner,
  playerBit,
  Rider,
  Settler,
  SettlerNeeds,
  Stockpile,
  StoreSharing,
  SupplyRun,
  setStockAmount,
  TradeRoute,
  writeMarketGlut,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  parseSaveGame,
  playerCommand,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
import { bindEmployment } from '../../../src/systems/economy/jobs/index.js';
import { foodSourcesOf } from '../../../src/systems/family/food-sources.js';
import { qualitySources } from '../../../src/systems/family/quality-search.js';
import {
  marketBuyPrice,
  marketBuys,
  marketPricePct,
  marketSellPrice,
  setMarketDeal,
} from '../../../src/systems/market/index.js';
import { keepCredit } from '../../../src/systems/progression/index.js';
import { ACCOST_REST_TICKS, DEAL_TALK_TICKS } from '../../../src/systems/social/index.js';
import { workshopWorkforce } from '../../../src/systems/stores/workshop-workforce.js';
import { createVehicle } from '../../../src/systems/vehicles/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
import { FULL_TRADE_XP, PAIR_EARNED } from '../../fixtures/pair-lift.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { buildingAt, grassMap, settlerAt, WOOD } from '../economy/production/producer-supply/support.js';
import {
  CARRIER,
  HONEY,
  OPERATOR,
  utilityContent,
  WAREHOUSE,
} from '../economy/production/utility-content.js';

// A market: its merchants sell the owner's goods for trade value and buy others for it, at prices the
// owner's own trade moves.

const PLAYER = 0;
const ALLY = 1;
const MAP_WIDTH = 24;
const MAP_HEIGHT = 6;
const MARKET_X = 8;
const MARKET_Y = 2;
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
  buyPct: 150,
  sellFloorPct: 40,
  buyCeilingPct: 200,
  recoverySeconds: 600,
  goods: [
    { goodType: WOOD, value: 20, depth: 10, sellable: true },
    { goodType: DEAR, value: 100, depth: 10, sellable: true },
    { goodType: FOOD, value: 40, depth: 10, sellable: true },
    { goodType: PLANK, value: 50, depth: 10, sellable: false },
  ],
};
const [WOOD_TRADE, DEAR_TRADE] = MARKET.goods as [(typeof MARKET.goods)[0], (typeof MARKET.goods)[0]];
const MERCHANTS = 3;
/** Ticks in which a staffed market strikes a handful of deals. */
const TRADING_TICKS = 3000;

function marketContent(): ContentSet {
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
        ...base.buildings,
        {
          typeId: BAZAAR,
          id: 'work_bazaar',
          kind: 'workplace',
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

function town({ merchants = 1, porter = true, wood = 0, shelf = 0 } = {}): Town {
  const sim = new Simulation({ seed: 1, content: marketContent(), map: grassMap(MAP_WIDTH, MAP_HEIGHT) });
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
    order(place, WOOD, 'sell');
    order(place, DEAR, 'buy');
    place.sim.run(4 * TRADING_TICKS);
    const { sim, warehouse } = place;
    expect(unitsIn(sim, warehouse, WOOD)).toBeLessThan(60);
    expect(unitsIn(sim, warehouse, DEAR)).toBeGreaterThan(0);
    expect(glutOf(place, WOOD)).toBeGreaterThan(0);
    expect(glutOf(place, DEAR)).toBeLessThan(0);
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

  it('does not trade without orders', () => {
    const place = town({ merchants: 2, wood: 20 });
    place.sim.run(TRADING_TICKS);
    expect(unitsIn(place.sim, place.warehouse, WOOD)).toBe(20);
    expect(tradeValueOf(place)).toBe(0);
  });
});

describe('a merchant', () => {
  it('strikes his deal in talk with a lonely neighbour, whose company the round restores', () => {
    const place = town({ porter: false, shelf: SHELF });
    const { sim } = place;
    expect(needsEnabled(sim.world)).toBe(true);
    const neighbour = owned(sim, settlerAt(sim, MARKET_X + 3, MARKET_Y, OPERATOR));
    sim.world.mut(neighbour, SettlerNeeds).enjoyment = fx.div(fx.fromInt(2), fx.fromInt(5));
    order(place, WOOD, 'sell');
    let met = false;
    for (let t = 0; t < TRADING_TICKS && tradeValueOf(place) === 0; t++) {
      sim.step();
      met ||= sim.world.tryGet(neighbour, Chat)?.kind === 'deal';
    }
    expect(met).toBe(true);
    expect(tradeValueOf(place)).toBe(WOOD_TRADE.value);
  });

  it('holds nobody long and leaves each neighbour alone for a while after a talk', () => {
    const place = town({ merchants: MERCHANTS, porter: false, shelf: SHELF });
    const { sim } = place;
    const neighbour = owned(sim, settlerAt(sim, MARKET_X + 3, MARKET_Y, OPERATOR));
    order(place, WOOD, 'sell');
    const stops: number[] = [];
    let before = false;
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      const now = sim.world.tryGet(neighbour, Chat)?.kind === 'deal';
      if (now && !before) stops.push(t);
      const talk = now ? sim.world.tryGet(neighbour, CurrentAtomic) : undefined;
      if (talk?.atomicId === LISTEN_ATOMIC_ID) expect(talk.duration).toBeLessThanOrEqual(DEAL_TALK_TICKS);
      before = now;
    }
    expect(stops.length).toBeGreaterThan(1);
    stops.slice(1).forEach((at, i) => {
      expect(at - (stops[i] ?? at)).toBeGreaterThanOrEqual(ACCOST_REST_TICKS);
    });
  });

  it('waits long for a customer before he talks the next deal over alone', () => {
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
    expect((deals[1] ?? 0) - (deals[0] ?? 0)).toBeGreaterThanOrEqual(ACCOST_REST_TICKS);
  });

  it('talks a deal over alone when nobody is near', () => {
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

  it('strikes two deals in a talk once practised, and keeps the right to the second while it finds none', () => {
    const place = town({ porter: false, shelf: 1 });
    const { sim, bazaar } = place;
    const [merchant] = place.merchants as [Entity];
    setTrackXp(sim.world, merchant, TRADER_TRACK, FULL_TRADE_XP);
    keepCredit(sim.world, merchant, 'trips', PAIR_EARNED);
    order(place, WOOD, 'sell');
    const soldInOneTalk = (): number => {
      const before = unitsIn(sim, bazaar, WOOD);
      for (let t = 0; t < TRADING_TICKS && unitsIn(sim, bazaar, WOOD) === before; t++) sim.step();
      return before - unitsIn(sim, bazaar, WOOD);
    };
    expect(soldInOneTalk()).toBe(1);
    setStockAmount(sim.world, bazaar, WOOD, 4);
    expect([soldInOneTalk(), soldInOneTalk()]).toEqual([2, 2]);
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
    expect(sim.workStatus(merchant)).toEqual({ kind: 'marketNoOrders' });
    order(place, WOOD, 'sell');
    expect(sim.workStatus(merchant)).toBeUndefined();
    sim.world.mut(bazaar, MarketTrade).value = MARKET.purse;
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
  order(place, WOOD, 'sell');
  order(place, DEAR, 'buy');
  place.sim.run(TRADING_TICKS);
  const saved = parseSaveGame(JSON.parse(serializeSaveGame(exportSaveGame(place.sim))));
  const restored = restoreSimulation(saved, {
    content: marketContent(),
    map: grassMap(MAP_WIDTH, MAP_HEIGHT),
  });
  place.sim.run(TRADING_TICKS);
  restored.run(TRADING_TICKS);
  expect(restored.hashState()).toBe(place.sim.hashState());
});
