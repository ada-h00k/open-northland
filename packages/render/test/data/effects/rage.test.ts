import { describe, expect, it } from 'vitest';
import { packedRage, RAGE_GLOW_STEPS, RAGE_SPENT, RAGE_UNIT } from '../../../src/data/effects/rage.js';

describe('rage on a drawn body', () => {
  it('packs a pulsing glow above the frost value while raging and one mark while spent', () => {
    const levels = new Set<number>();
    for (let tick = 0; tick < 24; tick++) {
      const packed = packedRage({ rage: 'raging' }, tick);
      expect(packed % RAGE_UNIT).toBe(0);
      levels.add(packed / RAGE_UNIT);
    }
    expect(Math.min(...levels)).toBeGreaterThan(RAGE_GLOW_STEPS / 3);
    expect(Math.max(...levels)).toBe(RAGE_GLOW_STEPS);
    expect(levels.size).toBeGreaterThan(1);
    expect(packedRage({ rage: 'spent' }, 3)).toBe(RAGE_SPENT * RAGE_UNIT);
    expect(packedRage({}, 3)).toBe(0);
  });
});
