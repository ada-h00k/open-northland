import { describe, expect, it } from 'vitest';
import { LightSiteList } from '../../../src/data/lighting/light-sites.js';
import { bodyLights } from '../../../src/data/lighting/night-openings.js';
import {
  FLASH_BURST_TICKS,
  FLASH_CUT_TICKS,
  FLASH_TICKS,
  flashAt,
  NO_WORK,
  SHORTEST_FLASH_TICKS,
  type WorkedBatch,
  WorkLights,
} from '../../../src/data/lighting/work-light.js';

const HOUSE = 7;
const FULL_NIGHT = 1;
const COLOURS = 5;
/** A batch that starts at tick 100, with room for twice its flashes. */
const LONG: WorkedBatch = { from: 100, ticks: COLOURS * FLASH_TICKS * 2 };

/** The flashes `batch` shows over its whole length: the ticks each is up. */
function flashesOf(batch: WorkedBatch): Map<number, number> {
  const seen = new Map<number, number>();
  for (let tick = batch.from; tick <= batch.from + batch.ticks; tick++) {
    const { share, flash } = flashAt(batch, COLOURS, tick);
    if (share > 0) seen.set(flash, (seen.get(flash) ?? 0) + 1);
  }
  return seen;
}

describe('flashAt', () => {
  it('goes once through the colours in order, each as long as the others, and ends dark', () => {
    const seen = flashesOf(LONG);
    expect([...seen.keys()]).toEqual([0, 1, 2, 3, 4]);
    expect(new Set(seen.values()).size).toBe(1);
    expect(flashAt(LONG, COLOURS, LONG.from + LONG.ticks).share).toBe(0);
  });

  it('bursts up fast, dies away and stays dark until the next', () => {
    const at = (tick: number) => flashAt(LONG, COLOURS, LONG.from + tick).share;
    expect([at(0), at(FLASH_BURST_TICKS), at(FLASH_TICKS), at(FLASH_TICKS * 2 - 1)]).toEqual([0, 1, 0, 0]);
    expect(at(FLASH_TICKS / 2)).toBeGreaterThan(at(FLASH_TICKS * 0.75));
  });

  it('leaves out the last colours of a batch too short for them all', () => {
    const short = { from: 0, ticks: SHORTEST_FLASH_TICKS * 2.5 };
    expect([...flashesOf(short).keys()]).toEqual([0, 1]);
    expect([short.ticks / 2, short.ticks].map((tick) => flashAt(short, COLOURS, tick).share)).toEqual([0, 0]);
    expect([...flashesOf({ from: 0, ticks: SHORTEST_FLASH_TICKS / 2 }).keys()]).toEqual([0]);
  });
});

describe('WorkLights', () => {
  const house = (batch: WorkedBatch | undefined) => [{ ref: HOUSE, colours: COLOURS, batch }];
  const second = LONG.from + LONG.ticks / COLOURS + FLASH_BURST_TICKS;

  it('shows a house at work wherever its batch stands, and holds in a pause', () => {
    const lights = new WorkLights();
    lights.advance(house(undefined), second);
    expect(lights.of(HOUSE)).toEqual(NO_WORK);
    lights.advance(house(LONG), second);
    expect(lights.of(HOUSE)).toEqual({ share: 1, flash: 1 });
    lights.advance(house(LONG), second);
    expect(lights.of(HOUSE)).toEqual({ share: 1, flash: 1 });
    lights.advance([], second);
    expect(lights.of(HOUSE)).toBe(NO_WORK);
  });

  it('lets a flash die away in its colour when its craftsman leaves', () => {
    const lights = new WorkLights();
    lights.advance(house(LONG), second);
    lights.advance(house(undefined), second + FLASH_CUT_TICKS / 2);
    expect(lights.of(HOUSE)).toEqual({ share: 0.5, flash: 1 });
    lights.advance(house(undefined), second + FLASH_CUT_TICKS);
    expect(lights.of(HOUSE).share).toBe(0);
  });
});

describe('LightSiteList.pushBody', () => {
  const lights = bodyLights([
    { kind: 'door', workColours: ['#40a0ff'], outline: [0, -20, 8, -20, 8, -4, 0, -4] },
  ]);
  const cast = (share: number) => {
    const out = new LightSiteList();
    out.pushBody(lights, HOUSE, FULL_NIGHT, 0, 0, 1, 1, { share, flash: 0 });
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
