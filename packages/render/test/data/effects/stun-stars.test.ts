import { describe, expect, it } from 'vitest';
import { paintStunStar, STUN_STAR_FRAME_PX } from '../../../src/data/effects/stun-stars.js';

const SIDE = 41;
const MIDDLE = Math.floor(STUN_STAR_FRAME_PX / 2);

/** The middle pixel of frame 1 of two, painted from an evenly grey art, and the same pixel of frame 0. */
function paintedMiddle(grey: number, alpha: number): { star: number[]; beside: number[] } {
  const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([grey, grey, grey, alpha], i);
  const sheet = new Uint8Array(STUN_STAR_FRAME_PX * STUN_STAR_FRAME_PX * 2 * 4);
  paintStunStar({ pixels, width: SIDE, middleX: SIDE / 2, middleY: SIDE / 2 }, sheet, 2, 1);
  const pixel = (frame: number): number[] => {
    const at = ((MIDDLE * 2 + frame) * STUN_STAR_FRAME_PX + MIDDLE) * 4;
    return [...sheet.subarray(at, at + 4)];
  };
  return { star: pixel(1), beside: pixel(0) };
}

describe('paintStunStar', () => {
  it('turns silver into darker and lighter gold, premultiplied, in its own frame alone', () => {
    const [rim = 0, , rimBlue = 0] = paintedMiddle(20, 255).star;
    const [shade = 0, shadeGreen = 0, shadeBlue = 0] = paintedMiddle(140, 255).star;
    expect(rim).toBeLessThan(shade);
    expect(rimBlue).toBeLessThan(rim);
    expect(shade).toBeGreaterThan(shadeGreen);
    expect(shadeGreen).toBeGreaterThan(shadeBlue);
    const glint = paintedMiddle(240, 100);
    expect(glint.star).toEqual([160, 158, 125, 160]);
    expect(glint.beside).toEqual([0, 0, 0, 0]);
  });
});
