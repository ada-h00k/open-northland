import { describe, expect, it } from 'vitest';
import { tileToScreen } from '../../../src/data/projection/index.js';
import { roundedTrack } from '../../../src/data/scene/ship-track.js';

/** The curve a ship draws on: the lattice track rounded over the legs around it. */
describe('roundedTrack', () => {
  const screenAt = (track: readonly { hx: number; hy: number }[], at: number) => {
    const tile = roundedTrack(track, at);
    return tileToScreen(tile.x, tile.y);
  };
  const EAST_THEN_SOUTH = [
    ...Array.from({ length: 11 }, (_, i) => ({ hx: i, hy: 0 })),
    ...Array.from({ length: 10 }, (_, i) => ({ hx: 10, hy: 2 * (i + 1) })),
  ];
  const CORNER = 10;

  it('starts and ends on the ends of its track, and keeps a straight stretch', () => {
    const last = EAST_THEN_SOUTH.length - 1;
    expect(screenAt(EAST_THEN_SOUTH, 0)).toEqual(tileToScreen(0, 0));
    expect(screenAt(EAST_THEN_SOUTH, last)).toEqual(tileToScreen(5, 10));
    expect(screenAt(EAST_THEN_SOUTH, 5).y).toBeCloseTo(0);
  });

  it('cuts inside a corner', () => {
    const corner = tileToScreen(5, 0);
    const drawn = screenAt(EAST_THEN_SOUTH, CORNER);
    expect(drawn.x).toBeLessThan(corner.x);
    expect(drawn.y).toBeGreaterThan(corner.y);
  });

  it('moves a like distance along a like share of a leg, across every node', () => {
    const STEP = 0.25;
    for (let at = STEP; at < EAST_THEN_SOUTH.length - 1; at += STEP) {
      const from = screenAt(EAST_THEN_SOUTH, at - STEP);
      const to = screenAt(EAST_THEN_SOUTH, at);
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeLessThan(12);
    }
  });
});
