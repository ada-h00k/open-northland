import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { ProductionBonus, Stockpile } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { accrueBonusOutput } from '../../../../src/systems/economy/production/bonus-output.js';
import { recipesByProductOf } from '../../../../src/systems/index.js';
import { testContent } from '../../../fixtures/content.js';
import { CYCLE_TICKS, ctxOf, PLANK, sawmill } from './system/support.js';

/** The tribe the sawmill fixture spawns its carpenter as. */
const OPERATOR_TRIBE = 1;
const NATION_PLANK_TENTHS = 6;

function plankNationContent(): ContentSet {
  const content = testContent();
  return parseContentSet({
    ...content,
    tribes: content.tribes.map((tribe) =>
      tribe.typeId === OPERATOR_TRIBE
        ? { ...tribe, nation: { productionBonusTenths: { [PLANK]: NATION_PLANK_TENTHS } } }
        : tribe,
    ),
  });
}

describe('accrueBonusOutput', () => {
  it("banks the operator's nation tenths for the good, with no experience or tool", () => {
    const sim = new Simulation({ seed: 1, content: plankNationContent() });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const ctx = ctxOf(sim);
    const recipes = recipesByProductOf(sim.world, ctx, mill);
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    const cycle = [{ elapsed: CYCLE_TICKS, duration: CYCLE_TICKS, goodType: PLANK, operator: null }];
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipes);
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipes);
    // 6 + 6 tenths: one whole plank shelved, two tenths banked.
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1);
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(2);
  });
});
