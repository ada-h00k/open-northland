import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Chat,
  CurrentAtomic,
  GLUT_PER_UNIT,
  MarketTrade,
  marketGlutOf,
  needsEnabled,
  Owner,
  SettlerNeeds,
  Stockpile,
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
import {
  marketBuyPrice,
  marketBuys,
  marketPricePct,
  marketSellPrice,
} from '../../../src/systems/market/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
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
const MAP_WIDTH = 24;
const MAP_HEIGHT = 6;
const MARKET_X = 8;
const MARKET_Y = 2;
const BAZAAR = 95;
const TRADER = 95;
const TRADER_TRACK = 95;
const SHELF = 10;
/** The dear good of the fixture's market; the warehouse shelves it too. */
const DEAR = HONEY;
const MARKET = {
  purse: 400,
  buyPct: 150,
  sellFloorPct: 40,
  buyCeilingPct: 200,
  recoverySeconds: 600,
  goods: [
    { goodType: WOOD, value: 20, depth: 10 },
    { goodType: DEAR, value: 100, depth: 10 },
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
      jobs: [...base.jobs, { typeId: TRADER, id: 'trader' }],
      jobExperience: [
        ...base.jobExperience,
        { typeId: TRADER_TRACK, id: 'trader_general', jobType: TRADER, experienceFactor: 100 },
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
