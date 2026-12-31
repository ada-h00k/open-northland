import { describe, expect, it } from 'vitest';
import { gildStar } from '../../../src/data/effects/stun-stars.js';

describe('gildStar', () => {
  it('turns silver shades into darker and lighter gold in the given column of the sheet', () => {
    const silver = new Uint8ClampedArray([20, 20, 20, 255, 140, 140, 140, 255, 240, 240, 240, 128]);
    const sheet = new Uint8Array(2 * 3 * 4);
    gildStar(silver, 1, sheet, 2, 1);
    const [rim, shade, glint] = [0, 1, 2].map((row) => [
      ...sheet.subarray((row * 2 + 1) * 4, (row * 2 + 2) * 4),
    ]);
    expect(rim?.[0]).toBeLessThan(shade?.[0] ?? 0);
    for (const [red = 0, green = 0, blue = 0] of [rim ?? [], shade ?? []]) {
      expect(red).toBeGreaterThan(green);
      expect(green).toBeGreaterThan(blue);
    }
    expect(glint).toEqual([128, 126, 100, 128]); // premultiplied
    for (const row of [0, 1, 2]) expect([...sheet.subarray(row * 8, row * 8 + 4)]).toEqual([0, 0, 0, 0]);
  });
});
