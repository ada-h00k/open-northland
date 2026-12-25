import { describe, expect, it } from 'vitest';
import { glideTo, startGlide } from '../../../../src/gpu/sprite-pool/presentation/ship-glide.js';

/** A ship keeps its place and pace when its track moves under it, and closes onto the new one. */
describe('ship glide', () => {
  const PACE = 5;
  const JUMP = 20;

  it('follows a steady track exactly', () => {
    const glide = startGlide(0, 0, 0);
    for (let t = 1; t <= 10; t++) glideTo(glide, t, t * PACE, 0);
    expect([glide.offX, glide.offY]).toEqual([0, 0]);
  });

  it('eases a jump to a new track in, and ends on it', () => {
    const glide = startGlide(0, 0, 0);
    for (let t = 1; t <= 5; t++) glideTo(glide, t, t * PACE, 0);
    let drawn = 5 * PACE;
    for (let t = 6; t <= 80; t++) {
      glideTo(glide, t, t * PACE, JUMP);
      const x = t * PACE + glide.offX;
      const y = JUMP + glide.offY;
      if (t === 6) expect(y).toBeCloseTo(0);
      expect(x - drawn).toBeLessThan(2 * PACE);
      drawn = x;
    }
    expect([glide.offX, glide.offY]).toEqual([0, 0]);
  });

  it('eases two new tracks in a row in', () => {
    const glide = startGlide(0, 0, 0);
    for (let t = 1; t <= 5; t++) glideTo(glide, t, t * PACE, 0);
    let drawn = 0;
    for (let t = 6; t <= 80; t++) {
      glideTo(glide, t, t * PACE, t === 6 ? JUMP : 2 * JUMP);
      const y = (t === 6 ? JUMP : 2 * JUMP) + glide.offY;
      expect(Math.abs(y - drawn)).toBeLessThan(2 * PACE);
      drawn = y;
    }
    expect([glide.offX, glide.offY]).toEqual([0, 0]);
  });

  it('snaps to a place no ship sails to in a tick', () => {
    const glide = startGlide(0, 0, 0);
    glideTo(glide, 1, 5000, 0);
    expect(glide.offX).toBe(0);
  });
});
