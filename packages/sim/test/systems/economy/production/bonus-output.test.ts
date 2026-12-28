import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { ProductionBonus, Stockpile } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { accrueBonusOutput } from '../../../../src/systems/economy/production/bonus-output.js';
import { recipesByProductOf } from '../../../../src/systems/index.js';
import { testContent } from '../../../fixtures/content.js';
import { CYCLE_TICKS, ctxOf, PLANK, SAWMILL, sawmill, WOOD } from './system/support.js';

const HOUSE_TENTHS = 6;

/** The sawmill adding its own tenths to `goodTypes`, or to all it makes with none listed. */
function bonusMill(goodTypes: number[]): ContentSet {
  const base = testContent();
  const productionBonus = { tenths: HOUSE_TENTHS, goodTypes };
  return {
    ...base,
    buildings: base.buildings.map((type) => (type.typeId === SAWMILL ? { ...type, productionBonus } : type)),
  };
}

describe('accrueBonusOutput', () => {
  it.each([
    { kept: 'every good it makes', goodTypes: [], shelved: 1, banked: 2 },
    { kept: 'the plank', goodTypes: [PLANK], shelved: 1, banked: 2 },
    { kept: 'another good', goodTypes: [WOOD], shelved: 0, banked: undefined },
  ])("banks the house's own tenths kept to $kept, with no experience or tool", (row) => {
    const sim = new Simulation({ seed: 1, content: bonusMill(row.goodTypes) });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const ctx = ctxOf(sim);
    const recipes = recipesByProductOf(sim.world, ctx, mill);
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    const cycle = [{ elapsed: CYCLE_TICKS, duration: CYCLE_TICKS, goodType: PLANK, operator: null }];
    // Two cycles of 6 tenths: one whole plank shelved, two tenths banked.
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipes);
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipes);
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK) ?? 0).toBe(row.shelved);
    expect(sim.world.tryGet(mill, ProductionBonus)?.remainders.get(PLANK)).toBe(row.banked);
  });
});
