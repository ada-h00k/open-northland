import { describe, expect, it } from 'vitest';
import { LightSiteList } from '../../../src/data/lighting/light-sites.js';
import { bodyLights } from '../../../src/data/lighting/night-openings.js';
import {
  NO_WORK,
  WORK_LIGHT_OUT_TICKS,
  WORK_LIGHT_UP_TICKS,
  WorkLights,
  workColour,
} from '../../../src/data/lighting/work-light.js';

const HOUSE = 7;
const FULL_NIGHT = 1;
const TENDED: ReadonlyMap<number, number> = new Map([[HOUSE, 1]]);
const AWAY: ReadonlyMap<number, number> = new Map();
const house = (working: boolean) => [{ ref: HOUSE, working }];

describe('WorkLights', () => {
  it('comes up once someone crafts in the house and goes out after', () => {
    const lights = new WorkLights();
    lights.advance(house(false), AWAY, 0);
    expect(lights.of(HOUSE)).toBe(NO_WORK);
    lights.advance(house(true), TENDED, WORK_LIGHT_UP_TICKS / 3);
    expect(lights.of(HOUSE).share).toBeCloseTo(1 / 3);
    lights.advance(house(true), TENDED, WORK_LIGHT_UP_TICKS);
    expect(lights.of(HOUSE).share).toBeCloseTo(1);
    lights.advance(house(false), AWAY, WORK_LIGHT_UP_TICKS + WORK_LIGHT_OUT_TICKS / 2);
    expect(lights.of(HOUSE).share).toBeCloseTo(0.5);
    lights.advance(house(false), AWAY, WORK_LIGHT_UP_TICKS + WORK_LIGHT_OUT_TICKS);
    expect(lights.of(HOUSE).share).toBeCloseTo(0);
  });

  it('stays dark over a batch that waits for its worker, and over a meal eaten there', () => {
    const lights = new WorkLights();
    lights.advance(house(true), AWAY, 0);
    lights.advance(house(true), AWAY, 100);
    expect(lights.of(HOUSE)).toBe(NO_WORK);
    lights.advance(house(false), TENDED, 200);
    expect(lights.of(HOUSE)).toBe(NO_WORK);
  });

  it('is already lit in a working house that comes into view, and holds in a pause', () => {
    const lights = new WorkLights();
    lights.advance(house(true), TENDED, 500);
    const lit = lights.of(HOUSE);
    expect(lit.share).toBe(1);
    lights.advance(house(true), TENDED, 500);
    expect(lights.of(HOUSE)).toEqual(lit);
    lights.advance([], TENDED, 501);
    expect(lights.of(HOUSE)).toBe(NO_WORK);
  });
});

describe('workColour', () => {
  const COLOURS = [0xff0000, 0x00ff00, 0x0000ff, 0xffffff];
  const ROUND_SECONDS = 20;
  const brightest = (colour: number) => Math.max(colour >> 16, (colour >> 8) & 0xff, colour & 0xff);

  it('takes every colour in turn and turns softly from one to the next', () => {
    const at = (tenth: number) => workColour(COLOURS, HOUSE, 0, tenth / 10);
    const seen = Array.from({ length: ROUND_SECONDS * 10 }, (_, i) => at(i));
    for (const colour of COLOURS) expect(seen).toContain(colour);
    expect(seen.some((colour) => !COLOURS.includes(colour))).toBe(true);
    expect(Math.min(...seen.map(brightest))).toBe(0xff);
  });

  it('keeps the openings of one house apart', () => {
    for (const seconds of [0, 1.3, 40, 700]) {
      const shown = [0, 1, 2].map((opening) => workColour(COLOURS, HOUSE, opening, seconds));
      expect(new Set(shown).size).toBe(3);
    }
  });
});

describe('LightSiteList.pushBody', () => {
  const lights = bodyLights([
    { kind: 'door', workColours: ['#40a0ff'], outline: [0, -20, 8, -20, 8, -4, 0, -4] },
  ]);
  const cast = (share: number) => {
    const out = new LightSiteList();
    out.pushBody(lights, HOUSE, FULL_NIGHT, 0, 0, 1, 1, { share, seconds: 0 });
    return out.sites.map(({ strength, colour }) => [strength, colour]);
  };

  it('casts the work colour in place of the lamp as the work light comes up', () => {
    expect(cast(0)).toEqual([[1, undefined]]);
    expect(cast(0.25)).toEqual([
      [0.75, undefined],
      [0.25, 0x40a0ff],
    ]);
    expect(cast(1)).toEqual([[1, 0x40a0ff]]);
  });
});
