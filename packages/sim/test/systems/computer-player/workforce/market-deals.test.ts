import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { MarketTrade, marketDealsOf, Settler, setStockAmount } from '../../../../src/components/index.js';
import { contentIndex } from '../../../../src/core/content-index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { Simulation } from '../../../../src/index.js';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import { AI_PROFILES } from '../../../../src/systems/computer-player/difficulty.js';
import { DEFAULT_BUILD_ORDER } from '../../../../src/systems/computer-player/index.js';
import {
  marketDealOrders,
  releasedMerchants,
} from '../../../../src/systems/computer-player/workforce/market-deals.js';
import { buildingStaffing } from '../../../../src/systems/computer-player/workforce/staffing-plan.js';
import { SeatSupply, supplyLines } from '../../../../src/systems/computer-player/workforce/supply.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import {
  aiSim,
  BUILDER,
  CARRIER,
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  HQ_Y,
  IRON,
  JOINERY_TYPE,
  LEATHER,
  placeHq,
  SEAT,
  seatEconomy,
  spawnMen,
  VIKING,
  WOOD,
} from '../support.js';

const FOOD = 3;
const SHOES = 30;
const TRADER = 25;
const BAZAAR_TYPE = 62;
const MEN = 4;
/** More of anything than the seat keeps. */
const PLENTY = 100;

function marketContent(): ContentSet {
  const base = aiContent();
  const traded = [
    { goodType: LEATHER, value: 50, depth: 30, sellable: true },
    { goodType: SHOES, value: 60, depth: 30, sellable: true },
    { goodType: WOOD, value: 50, depth: 30, sellable: true },
    { goodType: FOOD, value: 40, depth: 40, sellable: true },
    { goodType: IRON, value: 150, depth: 30, sellable: false },
  ];
  return parseContentSet(
    withLooks({
      ...base,
      goods: [
        ...base.goods,
        { typeId: LEATHER, id: 'leather', weight: 1 },
        { typeId: SHOES, id: 'shoes', weight: 1 },
      ],
      jobs: [...base.jobs, { typeId: TRADER, id: 'trader' }],
      buildings: [
        ...base.buildings.map((b) =>
          b.typeId === HQ_TYPE
            ? {
                ...b,
                stock: [
                  ...b.stock,
                  ...[LEATHER, SHOES, IRON].map((goodType) => ({ goodType, capacity: PLENTY, input: false })),
                ],
              }
            : b,
        ),
        {
          typeId: BAZAAR_TYPE,
          id: 'work_bazaar',
          kind: 'workplace' as const,
          workers: [
            { jobType: TRADER, count: 5 },
            { jobType: CARRIER, count: 1 },
          ],
          stock: traded.map(({ goodType }) => ({ goodType, capacity: 10, input: true })),
          market: {
            purse: 2000,
            pursePerPerson: 0,
            buyPct: 300,
            sellFloorPct: 40,
            buyCeilingPct: 250,
            recoverySeconds: 600,
            talkValue: 10,
            dealSeconds: 2,
            goods: traded,
          },
        },
      ],
    }),
  );
}

interface Town {
  readonly sim: Simulation;
  readonly bazaar: Entity;
  /** The seat's `units` of a good, all in its headquarters. */
  readonly store: (good: number, units: number) => void;
  /** Send the seat's trade orders and let them land; the orders it sent. */
  readonly decide: () => readonly string[];
  /** The bazaar's orders now. */
  readonly deals: () => readonly string[];
}

function linesOf(good: number) {
  const lines = supplyLines(marketContent(), DEFAULT_BUILD_ORDER, 'opening').get(good);
  if (lines === undefined) throw new Error('setup: the good has no supply lines');
  return lines;
}

/** A computer seat of {@link MEN} with a joinery, which works iron, a finished bazaar and wood enough, none of
 *  it to spare. */
function town(): Town {
  const content = marketContent();
  const sim = aiSim(1, content);
  placeHq(sim);
  spawnMen(sim, MEN);
  for (const [type, x] of [
    [JOINERY_TYPE, 40],
    [BAZAAR_TYPE, 50],
  ] as const)
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, type, VIKING), x, y: HQ_Y, owner: SEAT });
  seatEconomy(sim, 'standard');
  sim.step();
  const bazaar = entityOfBuilding(sim, BAZAAR_TYPE);
  const store = (good: number, units: number) =>
    setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), good, units);
  store(WOOD, linesOf(WOOD).comfort);
  const nameOf = (good: number): string => contentIndex(content).goods.get(good)?.id ?? '';
  const seen = () => {
    const ctx = { ...ctxOf(sim), content };
    const owned = ownedBuildings(sim.world, SEAT);
    return { ctx, owned, supply: SeatSupply.of(sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER) };
  };
  return {
    sim,
    bazaar,
    store,
    decide: () => {
      const { ctx, owned, supply } = seen();
      const orders = marketDealOrders(sim.world, ctx, {
        player: SEAT,
        owned,
        supply,
        profile: AI_PROFILES.hard,
      });
      for (const order of orders) sim.enqueueSetup(order);
      sim.step();
      return orders.map((order) =>
        order.kind === 'setMarketDeal' ? `${order.deal} ${nameOf(order.goodType)}` : order.kind,
      );
    },
    deals: () => marketDealsOf(sim.world, bazaar).map(({ deal, goodType }) => `${deal} ${nameOf(goodType)}`),
  };
}

describe('a computer seat at its market', () => {
  it('sells the leather it has too much of and buys the iron its joinery is out of', () => {
    const t = town();
    t.store(LEATHER, PLENTY);
    t.store(IRON, 0);
    t.store(FOOD, 0);
    t.decide();
    expect(t.deals()).toEqual(['buy iron', 'sell leather']);
    expect(t.decide()).toEqual([]);
  });

  it('buys food for its hungry people while the workshops still have iron, and never sells any', () => {
    const t = town();
    // Enough to work with, less than the seat would rather have.
    t.store(IRON, linesOf(IRON).short);
    t.store(FOOD, 0);
    t.decide();
    expect(t.deals()).toEqual(['buy food_simple']);
    t.store(FOOD, PLENTY);
    t.decide();
    expect(t.deals()).toEqual(['buy iron']);
  });

  it('feeds its people before it buys iron past the last of it, though it was buying that already', () => {
    const t = town();
    t.store(FOOD, PLENTY);
    t.store(IRON, 0);
    t.decide();
    expect(t.deals()).toEqual(['buy iron']);
    t.store(FOOD, 0);
    t.store(IRON, linesOf(IRON).short);
    t.decide();
    expect(t.deals()).toEqual(['buy food_simple']);
  });

  it('sells the wood of its forests only while its herds and workshops leave nothing to spare', () => {
    const t = town();
    t.store(FOOD, PLENTY);
    t.store(IRON, PLENTY);
    t.store(WOOD, PLENTY);
    t.store(LEATHER, PLENTY);
    t.store(SHOES, PLENTY);
    t.decide();
    expect(t.deals()).toEqual(['sell leather', 'sell shoes']);
    t.store(LEATHER, 0);
    t.store(SHOES, 0);
    t.decide();
    expect(t.deals()).toEqual(['sell wood']);
  });

  it('counts what lies on its workshops’ input shelves as none to sell', () => {
    const t = town();
    t.store(FOOD, PLENTY);
    t.store(IRON, PLENTY);
    t.store(WOOD, 0);
    setStockAmount(t.sim.world, entityOfBuilding(t.sim, JOINERY_TYPE), WOOD, PLENTY);
    t.decide();
    expect(t.deals()).not.toContain('sell wood');
    t.store(WOOD, PLENTY);
    t.decide();
    expect(t.deals()).toEqual(['sell wood']);
  });

  it('sells down to what it keeps and starts again only with a load to spare', () => {
    const t = town();
    t.store(FOOD, PLENTY);
    t.store(IRON, PLENTY);
    t.store(LEATHER, 25);
    t.decide();
    expect(t.deals()).toEqual([]);
    t.store(LEATHER, PLENTY);
    t.decide();
    t.store(LEATHER, 25);
    t.decide();
    expect(t.deals()).toEqual(['sell leather']);
    t.store(LEATHER, 20);
    t.decide();
    expect(t.deals()).toEqual([]);
  });

  it('crews the market by the deals open to it, two while it saves for a purchase and one with no orders', () => {
    const t = town();
    const plan = () => {
      const ctx = { ...ctxOf(t.sim), content: t.sim.content };
      const owned = ownedBuildings(t.sim.world, SEAT);
      const supply = SeatSupply.of(t.sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER);
      const type = contentIndex(t.sim.content).buildings.get(BAZAAR_TYPE);
      if (type === undefined) throw new Error('setup: no bazaar type');
      const seat = { player: SEAT, owned, supply, profile: AI_PROFILES.hard };
      return buildingStaffing(t.sim.world, ctx, seat, t.bazaar, type, { operators: 1, carriers: 0 });
    };
    expect(plan()).toMatchObject({ operatorSurplus: 1, carrierSurplus: 0 });
    t.decide();
    expect(t.deals(), 'orders it has no trade value for').toEqual(['buy iron']);
    expect(plan()).toMatchObject({ operatorSurplus: 2, carrierSurplus: 0 });
    t.sim.world.mut(t.bazaar, MarketTrade).value = 460;
    expect(plan(), 'one unit of iron to pay for').toMatchObject({ operatorSurplus: 2, carrierSurplus: 0 });
    t.store(LEATHER, PLENTY);
    t.decide();
    expect(plan()).toMatchObject({ operatorSurplus: 4, carrierSurplus: 3 });
    t.store(LEATHER, 25);
    expect(plan()).toMatchObject({ operatorSurplus: 2, carrierSurplus: 1 });
    t.store(LEATHER, 0);
    t.sim.world.mut(t.bazaar, MarketTrade).value = 0;
    spawnMen(t.sim, 200, BUILDER);
    t.sim.step();
    expect(plan(), 'a merchant for each fifty people of a large town').toMatchObject({ operatorSurplus: 4 });
  });

  it('sends a merchant without a stall or a route back to the builders', () => {
    const t = town();
    const released = () =>
      releasedMerchants(t.sim.world, { ...ctxOf(t.sim), content: t.sim.content }, SEAT, BUILDER);
    expect(released()).toEqual([]);
    spawnMen(t.sim, 1, TRADER);
    t.sim.step();
    const merchant = [...t.sim.world.query(Settler)].find(
      (e) => t.sim.world.get(e, Settler).jobType === TRADER,
    );
    expect(released()).toEqual([{ kind: 'setJob', entity: merchant, jobType: BUILDER }]);
    const others = marketContent();
    const marketless = {
      ...others,
      buildings: others.buildings.filter((type) => type.typeId !== BAZAAR_TYPE),
    };
    expect(
      releasedMerchants(t.sim.world, { ...ctxOf(t.sim), content: marketless }, SEAT, BUILDER),
      'a trader of a nation without markets, whom his map made one',
    ).toEqual([]);
  });
});
