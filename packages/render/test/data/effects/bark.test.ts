import { describe, expect, it } from 'vitest';
import { BARK_SHEEN_STEPS, BARK_UNIT, packedBark } from '../../../src/data/effects/bark.js';
import { packedRage, RAGE_SPENT, RAGE_UNIT } from '../../../src/data/effects/rage.js';

/** A float32 holds every integer up to this exactly. */
const FLOAT32_EXACT_INTEGERS = 2 ** 24;

describe('bark skin on a drawn body', () => {
  it('packs a breathing sheen above every rage value under a ward and nothing without one', () => {
    expect(BARK_UNIT).toBeGreaterThan(RAGE_SPENT * RAGE_UNIT + RAGE_UNIT - 1);
    expect(packedRage({ rage: 'spent' }, 0)).toBeLessThan(BARK_UNIT);
    // The whole packed value stays an exact float32.
    expect((BARK_SHEEN_STEPS + 1) * BARK_UNIT).toBeLessThanOrEqual(FLOAT32_EXACT_INTEGERS);
    const levels = new Set<number>();
    for (let tick = 0; tick < 48; tick++) {
      const packed = packedBark({ warded: true }, tick);
      expect(packed % BARK_UNIT).toBe(0);
      levels.add(packed / BARK_UNIT);
    }
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...levels)).toBe(BARK_SHEEN_STEPS);
    expect(levels.size).toBeGreaterThan(1);
    expect(packedBark({}, 3)).toBe(0);
  });
});
