import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Chat,
  JobAssignment,
  MarketTrade,
  NeedOrder,
  Resting,
  SettlerNeeds,
  Stranded,
  setStockAmount,
  stampMissionBehaviour,
  VisitRest,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, playerCommand } from '../../../../src/index.js';
import { VISIT_IDLE_REST_TICKS } from '../../../../src/systems/social/index.js';
import { entityNode } from '../../../../src/systems/spatial/nodes.js';
import { ctxOf } from '../../../fixtures/context.js';
import { waterColumnMap } from '../../../fixtures/terrain.js';
import { buildingAt, grassMap, settlerAt } from '../../economy/production/producer-supply/support.js';
import { BAKERY, OPERATOR, WATER } from '../../economy/production/utility-content.js';
import {
  AT_STALLS_NODES,
  FAR,
  MAP_HEIGHT,
  MAP_WIDTH,
  MARKET,
  MARKET_X,
  MARKET_Y,
  MERCHANTS,
  offDoor,
  order,
  owned,
  PLANK,
  PLAYER,
  SHELF,
  type Town,
  TRADING_TICKS,
  town,
  tradeValueOf,
  unitsIn,
  withMerchant,
} from '../../market/support.js';

describe('a market with nothing to sell', () => {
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

  it.each(['merchant', 'customer'] as const)(
    'answers an order to talk given to the %s on the way with that very deal',
    (ordered) => {
      const place = town({ porter: false });
      const { sim, merchants } = place;
      const [merchant] = merchants as [Entity];
      const customer = owned(sim, settlerAt(sim, FAR, MARKET_Y, OPERATOR));
      order(place, PLANK, 'buy');
      runToTalk(place, customer, 'visit');
      const entity = ordered === 'merchant' ? merchant : customer;
      sim.enqueue(playerCommand(PLAYER, { kind: 'orderNeed', entity, need: 'enjoyment' }));
      sim.step();
      expect(sim.world.has(entity, NeedOrder)).toBe(true);
      for (let t = 0; t < TRADING_TICKS && sim.world.has(merchant, Chat); t++) {
        sim.step();
        expect(offDoor(place, merchant)).toBeLessThanOrEqual(AT_STALLS_NODES);
      }
      expect(tradeValueOf(place)).toBe(MARKET.talkValue);
      expect(sim.world.has(entity, NeedOrder)).toBe(false);
    },
  );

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
