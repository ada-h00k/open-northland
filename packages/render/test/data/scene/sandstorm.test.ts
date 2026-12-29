import { TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  STORM_SETTLE_SECONDS,
  sandAlphaOf,
  sandstormsOf,
  stormEllipse,
  stormInSight,
} from '../../../src/data/scene/sandstorm.js';
import { buildWeatherField, weatherAmountAt, withStormSand } from '../../../src/data/weather/field.js';

const START = 100;
const FULL = START + 8 * TICKS_PER_SECOND;
const END = START + 60 * TICKS_PER_SECOND;
const STORM = {
  player: 0,
  hx: 60,
  hy: 60,
  fromHx: 60,
  fromHy: 60,
  toHx: 90,
  toHy: 60,
  legFrom: FULL,
  legUntil: END,
  radius: 30,
  coreRadius: 20,
  startedAt: START,
  fullAt: FULL,
  until: END,
};
const world: WorldSnapshot = {
  tick: START,
  events: [],
  entities: [{ id: 7, components: { Sandstorm: STORM } }],
};
const strengthAt = (tick: number): number | undefined => sandstormsOf(world, tick)[0]?.strength;

describe('sandstormsOf', () => {
  it('raises a storm while it gathers, holds it and lets it settle by its end', () => {
    expect(strengthAt(START)).toBe(0);
    expect(strengthAt((START + FULL) / 2)).toBe(0.5);
    expect(strengthAt(FULL)).toBe(1);
    expect(strengthAt(END - STORM_SETTLE_SECONDS * TICKS_PER_SECOND)).toBe(1);
    expect(strengthAt(END)).toBe(0);
  });

  it('lets its wind pick up speed until it blows in full', () => {
    const blownIn = (tick: number): number =>
      (sandstormsOf(world, tick + TICKS_PER_SECOND)[0]?.blown ?? 0) -
      (sandstormsOf(world, tick)[0]?.blown ?? 0);
    expect(blownIn(START)).toBeLessThan(blownIn((START + FULL) / 2));
    expect(blownIn((START + FULL) / 2)).toBeLessThan(blownIn(FULL));
    expect(blownIn(FULL)).toBeCloseTo(1);
  });

  it('moves evenly along the leg it wanders', () => {
    const xAt = (tick: number): number => {
      const [storm] = sandstormsOf(world, tick);
      if (storm === undefined) throw new Error('no storm');
      return stormEllipse(storm).x;
    };
    expect(xAt(START)).toBe(xAt(FULL));
    expect(xAt((FULL + END) / 2)).toBeCloseTo((xAt(FULL) + xAt(END)) / 2);
    expect(xAt(END)).toBeGreaterThan(xAt(FULL));
  });
});

describe('sandAlphaOf', () => {
  it('draws a storm paler only as far as the weather blows its own sand', () => {
    const drawn = { id: 7 };
    const blowing = { ...drawn, hx: STORM.hx, hy: STORM.hy, radius: STORM.radius, core: 0.5 };
    const alone = sandAlphaOf(drawn, []);
    expect(sandAlphaOf(drawn, [{ ...blowing, id: 8, strength: 1 }])).toEqual(alone);
    const half = sandAlphaOf(drawn, [{ ...blowing, strength: 0.5 }]);
    const full = sandAlphaOf(drawn, [{ ...blowing, strength: 1 }]);
    for (const layer of ['ground', 'air'] as const) {
      expect(half[layer]).toBeLessThan(alone[layer]);
      expect(full[layer]).toBeLessThan(half[layer]);
    }
  });
});

describe('stormInSight', () => {
  const MAP = { width: 400, height: 400 };

  it('falls step by step as the storm wanders out of sight', () => {
    const sees = (hx: number): boolean => hx < STORM.hx;
    const shares = [-40, -5, 5, 40].map((dx) =>
      stormInSight({ hx: STORM.hx + dx, hy: STORM.hy, radius: STORM.radius, core: 0.7 }, sees, MAP),
    );
    expect(shares[0]).toBe(1);
    expect(shares[3]).toBe(0);
    expect(shares[1]).toBeLessThan(1);
    expect(shares[2]).toBeLessThan(shares[1] ?? 0);
    expect(shares[2]).toBeGreaterThan(0);
  });

  it('is whole for a storm all in sight at the edge of the map', () => {
    const sees = (hx: number, hy: number): boolean => hx >= 0 && hy >= 0;
    expect(stormInSight({ hx: 0, hy: 0, radius: STORM.radius, core: 0.7 }, sees, MAP)).toBe(1);
  });
});

describe('withStormSand', () => {
  it('blows sand over the storm alone, on top of a clear map', () => {
    const clear = buildWeatherField([], 200, 200);
    const stormy = withStormSand(clear, [{ ...STORM, id: 7, core: 0.5, strength: 1 }]);
    expect(stormy.any).toBe(true);
    const middle = weatherAmountAt(stormy, 'sand', 60, 60);
    expect(middle).toBeGreaterThan(0);
    expect(weatherAmountAt(stormy, 'sand', 85, 65)).toBeLessThan(middle);
    expect(weatherAmountAt(stormy, 'sand', 180, 180)).toBe(0);
    expect(clear.any).toBe(false);
  });
});
