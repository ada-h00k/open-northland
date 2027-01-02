import { describe, expect, it } from 'vitest';
import {
  Carrying,
  Chat,
  CurrentAtomic,
  IdleSince,
  JobAssignment,
  LISTEN_ATOMIC_ID,
  MarketTrade,
  MoveGoal,
  needsEnabled,
  PickupClaim,
  Position,
  Resting,
  Rider,
  Settler,
  SettlerNeeds,
  Stranded,
  setStockAmount,
  TradeRoute,
  writeMarketGlut,
} from '../../../../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../../../../src/core/loop.js';
import type { Entity } from '../../../../../../src/ecs/world.js';
import { fx, playerCommand } from '../../../../../../src/index.js';
import { positionOfNode } from '../../../../../../src/nav/halfcell.js';
import { bindEmployment } from '../../../../../../src/systems/economy/jobs/index.js';
import { isNextAtDeals } from '../../../../../../src/systems/market/index.js';
import { keepCredit } from '../../../../../../src/systems/progression/index.js';
import { interactionCell } from '../../../../../../src/systems/settlers/targets/index.js';
import { DEAL_TALK_TICKS, VISIT_IDLE_REST_TICKS } from '../../../../../../src/systems/social/index.js';
import { createVehicle } from '../../../../../../src/systems/vehicles/index.js';
import { ctxOf } from '../../../../../fixtures/context.js';
import { FULL_TRADE_XP, PAIR_EARNED } from '../../../../../fixtures/pair-lift.js';
import { setTrackXp } from '../../../../../fixtures/skill.js';
import { waterColumnMap } from '../../../../../fixtures/terrain.js';
import { settlerAt, WOOD } from '../../../../economy/production/producer-supply/support.js';
import { OPERATOR } from '../../../../economy/production/utility-content.js';
import {
  HANDCART,
  MAP_HEIGHT,
  MAP_WIDTH,
  MARKET,
  MARKET_X,
  MARKET_Y,
  MERCHANTS,
  order,
  owned,
  PLAYER,
  SHELF,
  TRADER,
  TRADER_TRACK,
  TRADING_TICKS,
  town,
  tradeValueOf,
  unitsIn,
  WOOD_TRADE,
  withMerchant,
} from '../../../../market/support.js';

/** Neighbours enough for every merchant to have his next customer at once. */
const CROWD = 30;
/** Units that come to the shelf one at a time, and the longest one of them may wait for a merchant. */
const UNITS_ONE_BY_ONE = 10;
const ONE_DEAL_TICKS = 40 * TICKS_PER_SECOND;
/** A minute, below which a merchant with no customer is not waiting long. */
const LONG_WAIT_TICKS = 60 * TICKS_PER_SECOND;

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
