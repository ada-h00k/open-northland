import { describe, expect, it } from 'vitest';
import { buildWeatherField, softenedField, weatherAmountAt } from '../../../src/data/weather/field.js';

const MAP_NODES = 100;

describe('weather field', () => {
  it('covers the whole map and scales density to 0..1', () => {
    const field = buildWeatherField(
      [{ weather: 'snow', min: { hx: -10, hy: -10 }, max: { hx: 200, hy: 200 }, density: 2500 }],
      MAP_NODES,
      MAP_NODES,
    );
    expect(weatherAmountAt(field, 'snow', 0, 0)).toBeCloseTo(0.25);
    expect(weatherAmountAt(field, 'snow', 99, 99)).toBeCloseTo(0.25);
    expect(weatherAmountAt(field, 'rain', 50, 50)).toBe(0);
  });

  it('lets a later write win, including a zero clear', () => {
    const field = buildWeatherField(
      [
        { weather: 'rain', min: { hx: 0, hy: 0 }, max: { hx: 99, hy: 99 }, density: 10000 },
        { weather: 'rain', min: { hx: 0, hy: 0 }, max: { hx: 20, hy: 20 }, density: 0 },
      ],
      MAP_NODES,
      MAP_NODES,
    );
    expect(weatherAmountAt(field, 'rain', 5, 5)).toBe(0);
    expect(weatherAmountAt(field, 'rain', 95, 95)).toBe(1);
  });

  it('blends bilinearly between sector centres', () => {
    const field = buildWeatherField(
      [{ weather: 'sand', min: { hx: 0, hy: 0 }, max: { hx: 9, hy: 99 }, density: 10000 }],
      MAP_NODES,
      MAP_NODES,
    );
    expect(weatherAmountAt(field, 'sand', 5, 50)).toBe(1);
    expect(weatherAmountAt(field, 'sand', 10, 50)).toBeCloseTo(0.5);
    expect(weatherAmountAt(field, 'sand', 15, 50)).toBe(0);
  });

  it('softens a border over the sectors around it, its middle where the map wrote it', () => {
    const hard = buildWeatherField(
      [{ weather: 'rain', min: { hx: 0, hy: 0 }, max: { hx: 94, hy: 199 }, density: 10000 }],
      200,
      200,
    );
    const soft = softenedField(hard);
    const row = [45, 75, 85, 95, 105, 115, 145].map((hx) => weatherAmountAt(soft, 'rain', hx, 100));
    const full = row[0] ?? 0;
    expect(row).toEqual([...row].sort((a, b) => b - a));
    expect(weatherAmountAt(soft, 'rain', 90, 100)).toBeCloseTo(full / 2);
    // Neither side of the border falls or rises in one step.
    expect(weatherAmountAt(soft, 'rain', 80, 100)).toBeLessThan(full);
    expect(weatherAmountAt(soft, 'rain', 100, 100)).toBeGreaterThan(0);
    expect(row.at(-1)).toBe(0);
  });

  it('leaves a map of even weather as it is', () => {
    const even = buildWeatherField(
      [{ weather: 'snow', min: { hx: 0, hy: 0 }, max: { hx: 99, hy: 99 }, density: 2000 }],
      MAP_NODES,
      MAP_NODES,
    );
    for (const hx of [5, 50, 95])
      expect(weatherAmountAt(softenedField(even), 'snow', hx, 5)).toBeCloseTo(0.2);
  });
});
