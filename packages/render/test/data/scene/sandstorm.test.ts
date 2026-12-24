import { TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { STORM_RISE_SECONDS, STORM_SETTLE_SECONDS, sandstormsOf } from '../../../src/data/scene/sandstorm.js';
import { buildWeatherField, weatherAmountAt, withStormSand } from '../../../src/data/weather/field.js';

const START = 100;
const END = START + 60 * TICKS_PER_SECOND;
const STORM = { player: 0, hx: 60, hy: 60, radius: 30, coreRadius: 20, startedAt: START, until: END };
const world: WorldSnapshot = {
  tick: START,
  events: [],
  entities: [{ id: 7, components: { Sandstorm: STORM } }],
};
const strengthAt = (tick: number): number | undefined => sandstormsOf(world, tick)[0]?.strength;

describe('sandstormsOf', () => {
  it('raises a storm from its call, holds it and lets it settle by its end', () => {
    expect(strengthAt(START)).toBe(0);
    expect(strengthAt(START + STORM_RISE_SECONDS * TICKS_PER_SECOND)).toBe(1);
    expect(strengthAt(END - STORM_SETTLE_SECONDS * TICKS_PER_SECOND)).toBe(1);
    expect(strengthAt(END)).toBe(0);
  });
});

describe('withStormSand', () => {
  it('blows sand over the storm alone, on top of a clear map', () => {
    const clear = buildWeatherField([], 200, 200);
    const stormy = withStormSand(clear, [{ ...STORM, core: 0.5, strength: 1 }]);
    expect(stormy.any).toBe(true);
    const middle = weatherAmountAt(stormy, 'sand', 60, 60);
    expect(middle).toBeGreaterThan(0);
    expect(weatherAmountAt(stormy, 'sand', 85, 65)).toBeLessThan(middle);
    expect(weatherAmountAt(stormy, 'sand', 180, 180)).toBe(0);
    expect(clear.any).toBe(false);
  });
});
