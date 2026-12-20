import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { CHILD_FOOD_UNITS, MAX_CHILD_FOOD_UNITS, setCustomRules } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { childFoodCost } from '../../../../src/systems/family/children/food-cost.js';
import { withNationTraits } from '../../../fixtures/content/nation.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';

const DEAR_NATION = 1;
const PLAIN_NATION = 2;
const EXTRA_FOOD = 1;

function dearChildContent(): ContentSet {
  return withNationTraits(testContent(), DEAR_NATION, { childFoodExtra: EXTRA_FOOD });
}

describe('childFoodCost', () => {
  it("adds the nation's extra to the match rule, capped at the rule's maximum", () => {
    const sim = new Simulation({ seed: 1, content: dearChildContent() });
    const ctx = ctxOf(sim);
    expect(childFoodCost(sim.world, ctx, PLAIN_NATION)).toBe(CHILD_FOOD_UNITS);
    expect(childFoodCost(sim.world, ctx, DEAR_NATION)).toBe(CHILD_FOOD_UNITS + EXTRA_FOOD);
    setCustomRules(sim.world, { childFoodUnits: MAX_CHILD_FOOD_UNITS });
    expect(childFoodCost(sim.world, ctx, DEAR_NATION)).toBe(MAX_CHILD_FOOD_UNITS);
  });
});
