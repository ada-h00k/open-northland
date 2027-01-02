import { describe, expect, it } from 'vitest';
import { RAGE_GLOW_STEPS, RAGE_SPENT, rageLevel } from '../../../src/data/effects/rage.js';

describe('rage on a drawn body', () => {
  it('pulses while it rages and keeps one mark while spent', () => {
    const levels = new Set<number>();
    for (let tick = 0; tick < 24; tick++) levels.add(rageLevel({ rage: 'raging' }, tick));
    expect(Math.min(...levels)).toBeGreaterThan(RAGE_GLOW_STEPS / 3);
    expect(Math.max(...levels)).toBe(RAGE_GLOW_STEPS);
    expect(levels.size).toBeGreaterThan(1);
    expect(rageLevel({ rage: 'spent' }, 3)).toBe(RAGE_SPENT);
    expect(rageLevel({}, 3)).toBe(0);
  });
});
