import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { ComputerDifficulty, EconomicSide } from '../../../src/components/index.js';
import { computerProfileOf } from '../../../src/systems/computer-player/difficulty.js';
import { seatRaisesStormHouse } from '../../../src/systems/computer-player/storm-house.js';
import { seatCraftPlans } from '../../../src/systems/computer-player/workforce/craft.js';
import type { StockCraftPlan } from '../../../src/systems/computer-player/workforce/craft-stock.js';
import { aiContent } from '../../fixtures/ai-content.js';
import { aiSim, ctxOf, makeAiSeat, placeHq, SEAT, STONE, seatEconomy, TOWER_TYPE } from './support.js';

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
              kin: { walkPacePct: 50, attackPacePct: 50 },
              wanderRadius: 0,
              wanderPace: 60,
            },
          }
        : type,
    ),
  };
}

const STORM_SIDES: readonly EconomicSide[] = ['ironArms', 'healingLine', 'goldLine'];

/** {@link stormContent} with a nation that brews the healing balm too. */
function stormAndBalmContent(): ContentSet {
  const base = stormContent();
  const [first] = base.goods;
  if (first === undefined) throw new Error('setup: no goods');
  const typeId = Math.max(...base.goods.map((good) => good.typeId)) + 1;
  return { ...base, goods: [...base.goods, { ...first, typeId, id: 'balm_heal' }] };
}

function stormSeat(
  difficulty: ComputerDifficulty,
  sides: readonly EconomicSide[],
  content: ContentSet = stormContent(),
) {
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.step();
  makeAiSeat(sim, SEAT, {}, difficulty);
  seatEconomy(sim, 'standard', sides);
  return { sim, ctx: { ...ctxOf(sim), content } };
}

describe('the oil and the coins of a seat that may raise a storm house', () => {
  it.each([
    ['hard', STORM_SIDES, true],
    ['easy', STORM_SIDES, false],
    ['hard', ['ironArms', 'healingLine'], false],
    ['hard', [...STORM_SIDES, 'noRoom'], false],
  ] as const)(
    'goes to its priests before the homes and the other brews, %s with %j: %s',
    (difficulty, sides, kept) => {
      const { sim, ctx } = stormSeat(difficulty, sides);
      const profile = computerProfileOf(sim.world, SEAT);
      expect(seatRaisesStormHouse(sim.world, ctx, SEAT, profile)).toBe(kept);
      const plans = seatCraftPlans(sim.world, ctx, SEAT, profile);
      const oil = (plans.work_druid_01 as StockCraftPlan).wants.find((want) =>
        want.goods.includes('holy_oil'),
      );
      expect(oil?.target.kind).toBe(kept ? 'units' : 'fuel');
      // The coins only for the standing house: struck ahead, they take the gold its bill waits for.
      const mint = plans.work_coin_mint as StockCraftPlan;
      const coins = 'wants' in mint ? mint.wants.find((want) => want.goods.includes('coin')) : undefined;
      expect(coins?.target).toEqual(kept ? { kind: 'fuel', building: 'work_pyramid' } : undefined);
    },
  );

  it('strikes the storm its coins although its druids have a balm to brew as well', () => {
    const { sim, ctx } = stormSeat('hard', STORM_SIDES, stormAndBalmContent());
    const plans = seatCraftPlans(sim.world, ctx, SEAT, computerProfileOf(sim.world, SEAT));
    const wants = (plan: unknown) => (plan as StockCraftPlan).wants.flatMap((want) => want.goods);
    expect(wants(plans.work_coin_mint)).toContain('coin');
    expect(wants(plans.work_druid_01)).toEqual(expect.arrayContaining(['holy_oil', 'balm_heal']));
  });
});
