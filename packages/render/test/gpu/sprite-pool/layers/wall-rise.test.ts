import { describe, expect, it } from 'vitest';
import { riseTimes } from '../../../../src/gpu/sprite-pool/layers/wall-rise.js';

const RGBA = 4;
const OPAQUE = 255;
const LAST_TIME = 255;

/** A frame drawn as rows of text, `#` for an opaque pixel. */
function timesOf(rows: readonly string[]): { at: (x: number, y: number) => number } {
  const width = rows[0]?.length ?? 0;
  const pixels = new Uint8ClampedArray(width * rows.length * RGBA);
  rows.forEach((row, y) => {
    for (let x = 0; x < width; x++) if (row[x] === '#') pixels[(y * width + x) * RGBA + 3] = OPAQUE;
  });
  const times = riseTimes(pixels, width, rows.length);
  return { at: (x, y) => times[y * width + x] ?? -1 };
}

describe('riseTimes', () => {
  it('times a piece running up the screen by its height over the ground, whole at the last time', () => {
    const { at } = timesOf(['..#', '.##', '###', '##.', '#..']);
    for (const above of [0, 1, 2]) {
      expect(at(1, 3 - above)).toBe(at(0, 4 - above));
      expect(at(2, 2 - above)).toBe(at(0, 4 - above));
    }
    expect(at(0, 4)).toBeGreaterThan(0);
    expect(at(0, 3)).toBeGreaterThan(at(0, 4));
    expect(at(0, 2)).toBe(LAST_TIME);
  });

  it('holds back a cap that overhangs the foot until the wall beside it is that high', () => {
    const wallHeight = 30;
    const { at } = timesOf(['##', ...Array.from({ length: wallHeight }, () => '.#')]);
    expect(at(0, 0)).toBe(at(1, 0));
    expect(at(0, 0)).toBe(LAST_TIME);
  });

  it('counts through the holes of a gate and raises a far arm after the near one before it', () => {
    const { at } = timesOf(['#.', '#.', '.#', '##', '##']);
    expect(at(0, 3)).toBe(at(1, 3));
    expect(at(1, 2)).toBeLessThan(at(0, 1));
    expect(at(0, 0)).toBe(LAST_TIME);
  });
});
