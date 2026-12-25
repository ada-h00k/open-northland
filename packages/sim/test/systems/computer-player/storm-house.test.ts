import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { ComputerDifficulty } from '../../../src/components/index.js';
import type { Simulation } from '../../../src/index.js';
import { computerProfileOf } from '../../../src/systems/computer-player/difficulty.js';
import { populationModule } from '../../../src/systems/computer-player/index.js';
import { seatRaisesStormHouse } from '../../../src/systems/computer-player/storm-house.js';
import { seatCraftPlans } from '../../../src/systems/computer-player/workforce/craft.js';
import type { StockCraftPlan } from '../../../src/systems/computer-player/workforce/craft-stock.js';
import { aiContent } from '../../fixtures/ai-content.js';
import { aiSim, ctxOf, makeAiSeat, placeHq, SEAT, STONE, TOWER_TYPE } from './support.js';

/** The fixture with its tower as the storm's house and its stone as a household ware of piety. */
function stormContent(): ContentSet {
  const base = aiContent();
  return {
    ...base,
    goods: base.goods.map((good) =>
      good.typeId === STONE
        ? {
            ...good,
            homeQuality: {
              effect: 'piety',
              deliveryValue: 1000,
              capacity: 5000,
              useCost: 3,
              fetchBelow: 3000,
              minimumHomeLevel: 0,
            },
          }
        : good,
    ),
    buildings: base.buildings.map((type) =>
      type.typeId === TOWER_TYPE
        ? {
            ...type,
            id: 'work_pyramid',
            sandstorm: {
              chargeGood: STONE,
              chargeFull: 10,
              radius: 40,
              coreRadius: 20,
              callRadius: 4,
              gatherSeconds: 1,
              seconds: 5,
              walkPacePct: 50,
              attackPacePct: 50,
              shotLossPct: 50,
            },
          }
        : type,
    ),
  };
}

function stormSeat(difficulty: ComputerDifficulty): { sim: Simulation; content: ContentSet } {
  const content = stormContent();
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.step();
  makeAiSeat(sim, SEAT, {}, difficulty);
  return { sim, content };
}

describe('the holy oil of a seat with a storm house', () => {
  it.each([
    ['hard', true],
    ['easy', false],
  ] as const)(
    'goes to the priests instead of the homes and past the druids other brews on %s: %s',
    (difficulty, kept) => {
      const { sim, content } = stormSeat(difficulty);
      const ctx = { ...ctxOf(sim), content };
      expect(seatRaisesStormHouse(sim.world, ctx, SEAT)).toBe(kept);
      // Holy oil starts off, so only a seat whose homes burn it sends an order.
      const orders = [...populationModule.run(sim.world, ctx, SEAT)];
      expect(
        orders.filter((order) => order.kind === 'setHouseholdGoodUse').map((order) => order.allowed),
      ).toEqual(kept ? [] : [true]);
      const plans = seatCraftPlans(sim.world, ctx, SEAT, computerProfileOf(sim.world, SEAT));
      const oil = (plans.work_druid_01 as StockCraftPlan).wants.find((want) =>
        want.goods.includes('holy_oil'),
      );
      expect(oil?.target.kind).toBe(kept ? 'units' : 'fuel');
    },
  );
});
