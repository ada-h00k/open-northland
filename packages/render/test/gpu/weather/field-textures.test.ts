import { describe, expect, it } from 'vitest';
import { buildWeatherField } from '../../../src/data/weather/field.js';
import { WeatherFieldTextures } from '../../../src/gpu/weather/field-textures.js';

const MAP_NODES = 100;
const VIEW = { minX: 0, minY: 0, maxX: 400, maxY: 400 };
const rainy = () =>
  buildWeatherField(
    [{ weather: 'rain', min: { hx: 0, hy: 0 }, max: { hx: 99, hy: 99 }, density: 3000 }],
    MAP_NODES,
    MAP_NODES,
  );

describe('WeatherFieldTextures', () => {
  it("shows a map's own weather from its first frame", () => {
    const textures = new WeatherFieldTextures();
    textures.set(rainy());
    textures.advance(0);
    expect(textures.maxAmount('rain', VIEW)).toBeCloseTo(0.3);
  });

  it('fades the first weather of a dry game in from none', () => {
    const textures = new WeatherFieldTextures();
    textures.advance(10);
    textures.set(rainy());
    textures.advance(10.1);
    expect(textures.maxAmount('rain', VIEW)).toBe(0);
    textures.advance(12);
    const rising = textures.maxAmount('rain', VIEW);
    expect(rising).toBeGreaterThan(0);
    expect(rising).toBeLessThan(0.3);
    for (let at = 13; at < 20; at++) textures.advance(at);
    expect(textures.maxAmount('rain', VIEW)).toBeCloseTo(0.3);
  });
});
