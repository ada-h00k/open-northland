import { describe, expect, it } from 'vitest';
import { Carrying } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import {
  MIN_STEP_TICKS,
  UNMODIFIED_STEP,
  walkStepModifiersOf,
  walkStepTicks,
} from '../../../src/systems/movement/walk-cost.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { settlerAt } from '../../fixtures/settler.js';

// The original's per-step cost for an ordinary adult
// civilian: a full E/W cell is two steps, so the cell figures are twice the step ones.

const SHOD = { ...UNMODIFIED_STEP, shoes: true };

describe('walkStepTicks', () => {
  it('applies age, combined gear rounding and script flags in engine order', () => {
    const m = { ...UNMODIFIED_STEP, equipmentWeight: 5 };
    expect(walkStepTicks(2, { ...m, age: 'baby' })).toBe(18); // 8*2 + floor(5/2)
    expect(walkStepTicks(2, { ...m, age: 'child' })).toBe(12);
    expect(walkStepTicks(2, { ...m, age: 'adult' })).toBe(10);
    expect(walkStepTicks(2, { ...m, age: 'baby', walksSlowly: true, walksFast: true })).toBe(34);
    expect(walkStepTicks(0, { ...m, shoes: true, walksFast: true })).toBe(3);
  });

  it('costs 2·roughness + 4 barefoot and 2·roughness + 2 shod for a rested walker, floored at 3', () => {
    // roughness: road/water 1, land 2, sand/beach/desert stone 3, mountain 4, snow 5 (and 0 on the maps).
    expect([0, 1, 2, 3, 4, 5].map((r) => walkStepTicks(r, UNMODIFIED_STEP))).toEqual([4, 6, 8, 10, 12, 14]);
    expect([0, 1, 2, 3, 4, 5].map((r) => walkStepTicks(r, SHOD))).toEqual([3, 4, 6, 8, 10, 12]);
  });

  it('drops the base two ticks for a speed amulet, before the floor of 3', () => {
    const FAST = { ...UNMODIFIED_STEP, stepTicksSaved: 2 };
    expect([0, 1, 2, 5].map((r) => walkStepTicks(r, FAST))).toEqual([3, 4, 6, 12]);
    expect([0, 1, 2, 5].map((r) => walkStepTicks(r, { ...FAST, shoes: true }))).toEqual([3, 3, 4, 10]);
    expect(walkStepTicks(2, { ...FAST, age: 'baby' })).toBe(12); // (4 + 2) * 2
  });

  it('charges a carried share of the penalties past a shod road step, their sum rounded up', () => {
    const WIND = { ...UNMODIFIED_STEP, shoes: true, stepTicksSaved: 2, stepPenaltyPct: 50 };
    expect([1, 2, 3, 4, 5].map((r) => walkStepTicks(r, WIND))).toEqual([3, 3, 4, 5, 6]);
    expect(walkStepTicks(2, { ...WIND, carrying: true })).toBe(4); // 2 + ceil((2 + 1) / 2)
    expect(walkStepTicks(4, { ...WIND, shoes: false, equipmentWeight: 5 })).toBe(7); // 2 + ceil((6 + 2 + 2) / 2)
  });

  it("adds a nation's ticks to the penalties and takes a swift nation's off the whole step", () => {
    const SLOW = { ...SHOD, stepTicksAdded: 1 };
    const QUICK = { ...SHOD, stepTicksAdded: -1 };
    expect([1, 2, 3, 4, 5].map((r) => walkStepTicks(r, SLOW))).toEqual([5, 7, 9, 11, 13]);
    expect([1, 2, 3, 4, 5].map((r) => walkStepTicks(r, QUICK))).toEqual([3, 5, 7, 9, 11]);
    const WIND = { stepTicksSaved: 2, stepPenaltyPct: 50, equipmentWeight: 5 };
    expect(walkStepTicks(2, { ...SLOW, ...WIND })).toBe(5); // 2 + ceil((2 + 1 + 2) / 2)
    expect(walkStepTicks(2, { ...QUICK, ...WIND })).toBe(3); // 2 - 1 + ceil((2 + 2) / 2)
  });

  it('scales the whole step by the walker’s own pace, above the floor of 3 only', () => {
    expect(walkStepTicks(2, { ...UNMODIFIED_STEP, pacePct: 200 })).toBe(4);
    expect(walkStepTicks(2, { ...UNMODIFIED_STEP, pacePct: 150 })).toBe(6); // 8 / 1.5, rounded up
    expect(walkStepTicks(2, { ...UNMODIFIED_STEP, pacePct: 1000 })).toBe(MIN_STEP_TICKS);
    expect(walkStepTicks(2, { ...UNMODIFIED_STEP, pacePct: 10 })).toBe(80);
  });

  it("drops the hauling tick for a good the walker's nation frees his job from carrying", () => {
    const PLAIN = 1;
    const FREE = 2;
    const COLLECTOR = 7;
    const MINER = 5;
    const STONE = 3;
    const WOOD = 2;
    const content = withNationTraits(testContent(), FREE, { carryFreeGoods: { [COLLECTOR]: [STONE] } });
    const sim = new Simulation({ seed: 1, content });
    const landStep = (tribe: number, jobType: number, goodType: number) => {
      const e = settlerAt(sim, { tribe, jobType });
      sim.world.add(e, Carrying, { goodType, amount: 1 });
      return walkStepTicks(2, walkStepModifiersOf(sim.world, e, content));
    };
    expect(landStep(FREE, COLLECTOR, STONE)).toBe(8);
    expect(landStep(FREE, COLLECTOR, WOOD)).toBe(9);
    expect(landStep(FREE, MINER, STONE)).toBe(9);
    expect(landStep(PLAIN, COLLECTOR, STONE)).toBe(9);
  });
});
