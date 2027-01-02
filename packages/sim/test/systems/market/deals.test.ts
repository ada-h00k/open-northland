import { describe, expect, it } from 'vitest';
import {
  Chat,
  GLUT_PER_UNIT,
  MarketTrade,
  Owner,
  playerBit,
  StoreSharing,
  SupplyRun,
  setStockAmount,
  VisitRest,
  writeMarketGlut,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  marketTurnoverView,
  parseSaveGame,
  playerCommand,
  restoreSimulation,
  serializeSaveGame,
} from '../../../src/index.js';
import { foodSourcesOf } from '../../../src/systems/family/food-sources.js';
import { qualitySources } from '../../../src/systems/family/quality-search.js';
import { marketBuyPrice, setMarketDeal } from '../../../src/systems/market/index.js';
import { workshopWorkforce } from '../../../src/systems/stores/workshop-workforce.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassMap, settlerAt, WOOD } from '../economy/production/producer-supply/support.js';
import { OPERATOR } from '../economy/production/utility-content.js';
import {
  ALLY,
  DEAR,
  DEAR_TRADE,
  FAR,
  FOOD,
  glutOf,
  MAP_HEIGHT,
  MAP_WIDTH,
  MARKET,
  MARKET_X,
  MARKET_Y,
  MERCHANTS,
  marketContent,
  order,
  owned,
  PLANK,
  PLAYER,
  SHELF,
  TRADING_TICKS,
  town,
  tradeValueOf,
  unitsIn,
  WOOD_TRADE,
} from './support.js';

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
