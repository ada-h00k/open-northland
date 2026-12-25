import { describe, expect, it } from 'vitest';
import {
  BEARINGS_PER_POINT,
  BEARINGS_PER_TURN,
  bearingOf,
  bearingTurn,
  COMPASS_POINTS,
  pointOfBearing,
} from '../../src/nav/compass.js';

describe('compass', () => {
  it('names every point of a circle, clockwise from north, within a quarter of a point', () => {
    const RADIUS = 1000;
    for (let point = 0; point < COMPASS_POINTS; point++) {
      const angle = (point / COMPASS_POINTS) * 2 * Math.PI;
      const bearing = bearingOf(Math.round(Math.sin(angle) * RADIUS), Math.round(-Math.cos(angle) * RADIUS));
      if (bearing === undefined) throw new Error('no bearing');
      expect(pointOfBearing(bearing)).toBe(point);
      expect(Math.abs(bearingTurn(point * BEARINGS_PER_POINT, bearing))).toBeLessThan(BEARINGS_PER_POINT / 4);
    }
    expect(bearingOf(0, 0)).toBeUndefined();
  });

  it('turns the shorter way round, across north too', () => {
    const NEAR = 10;
    expect(bearingTurn(BEARINGS_PER_TURN - NEAR, NEAR)).toBe(2 * NEAR);
    expect(bearingTurn(NEAR, BEARINGS_PER_TURN - NEAR)).toBe(-2 * NEAR);
  });
});
