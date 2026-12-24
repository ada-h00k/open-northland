import { describe, expect, it } from 'vitest';
import type { AtlasFrame } from '../../../../src/data/sprites/atlas.js';
import { keelLine } from '../../../../src/gpu/sprite-pool/picking/keel-line.js';
import { pixelMask } from '../../../support/alpha-mask.js';

const WIDTH = 24;
const HEIGHT = 80;
const HULL = { top: 10, bottom: 40 } as const;
const FRAME: AtlasFrame = { x: 0, y: 0, width: WIDTH, height: HEIGHT, offsetX: 0, offsetY: 0 };

/** The keel line of a frame solid wherever `solid` says, one sampled column per texel. */
function keelOf(solid: (x: number, y: number) => boolean): number[] {
  const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) if (solid(x, y)) rgba[(y * WIDTH + x) * 4 + 3] = 255;
  }
  return [...keelLine(pixelMask(rgba, WIDTH, HEIGHT), { ...FRAME })];
}

const inHull = (_x: number, y: number): boolean => y >= HULL.top && y < HULL.bottom;
const HULL_KEEL = Array.from({ length: WIDTH }, (_, x) => [x, HULL.bottom]).flat();

describe('keelLine', () => {
  it('follows the bottom of the hull and not the oars that hang below it', () => {
    const isOarBlade = (x: number, y: number): boolean => x % 2 === 0 && y >= 55 && y < 73;
    expect(keelOf(inHull)).toEqual(HULL_KEEL);
    expect(keelOf((x, y) => inHull(x, y) || isOarBlade(x, y))).toEqual(HULL_KEEL);
  });

  it('skips a column with nothing as tall as a hull’s side, a bowsprit past the stem', () => {
    const stem = 20;
    const isBowsprit = (y: number): boolean => y >= 12 && y < 18;
    expect(keelOf((x, y) => (x < stem ? inHull(x, y) : isBowsprit(y)))).toEqual(HULL_KEEL.slice(0, stem * 2));
  });
});
