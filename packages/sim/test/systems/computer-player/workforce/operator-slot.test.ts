import { expect, it } from 'vitest';
import { contentIndex } from '../../../../src/core/content-index.js';
import { isOperatorSlot } from '../../../../src/systems/computer-player/workforce/operator-slot.js';
import { plannedOperators } from '../../../../src/systems/computer-player/workforce/staffing-rows.js';
import { ctxOf } from '../../../fixtures/context.js';
import { HUNTER, HUNTER_HOUSE, hunterHouseSim, WAREHOUSE } from '../../../fixtures/hunter-house.js';

it('posts hunters at the house whose game they dress, and at no other', () => {
  const sim = hunterHouseSim();
  const ctx = ctxOf(sim);
  const { buildings, harvestJobs } = contentIndex(sim.content);
  const house = buildings.get(HUNTER_HOUSE);
  const store = buildings.get(WAREHOUSE);
  if (house === undefined || store === undefined) throw new Error('the fixture holds both');
  expect(harvestJobs.has(HUNTER)).toBe(true);
  expect(isOperatorSlot(ctx, house, HUNTER)).toBe(true);
  expect(isOperatorSlot(ctx, store, HUNTER)).toBe(false);
  expect(plannedOperators(ctx, house)).toBeGreaterThan(0);
});
