import { describe, expect, it } from 'vitest';
import { AGILITY_SHEEN_STEPS, AGILITY_UNIT, packedAgility } from '../../../src/data/effects/agility.js';
import { packedRage, RAGE_SPENT, RAGE_UNIT } from '../../../src/data/effects/rage.js';

/** A float32 holds every integer up to this exactly. */
const FLOAT32_EXACT_INTEGERS = 2 ** 24;

describe('agility on a drawn body', () => {
  it('packs a breathing sheen above every rage value under a draught and nothing without one', () => {
    expect(AGILITY_UNIT).toBeGreaterThan(RAGE_SPENT * RAGE_UNIT + RAGE_UNIT - 1);
    expect(packedRage({ rage: 'spent' }, 0)).toBeLessThan(AGILITY_UNIT);
    // The whole packed value stays an exact float32.
    expect((AGILITY_SHEEN_STEPS + 1) * AGILITY_UNIT).toBeLessThanOrEqual(FLOAT32_EXACT_INTEGERS);
    const levels = new Set<number>();
    for (let tick = 0; tick < 48; tick++) {
      const packed = packedAgility({ agile: true }, tick);
      expect(packed % AGILITY_UNIT).toBe(0);
      levels.add(packed / AGILITY_UNIT);
    }
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...levels)).toBe(AGILITY_SHEEN_STEPS);
    expect(levels.size).toBeGreaterThan(1);
    expect(packedAgility({}, 3)).toBe(0);
  });
});
