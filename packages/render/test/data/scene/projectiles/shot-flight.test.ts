import { describe, expect, it } from 'vitest';
import { tileToScreen } from '../../../../src/data/projection/index.js';
import { type SiegeShot, shotPath, shotPoseAt } from '../../../../src/data/scene/index.js';
import { headingValency } from '../../../../src/data/sprites/index.js';
import { type ElevationField, makeElevationField } from '../../../../src/data/terrain/index.js';

/** A catapult's stone east over 16 map points at weapon speed 3: `16 * 8 / 3` ticks, the tick before its
 *  land tick spent on the aim. */
const SIXTEEN_POINT_FLIGHT_TICKS = 42;
const ROCK_MUNITION = 2;
/** Render facings. */
const WEST = 1;
const EAST = 4;
const SOUTH_EAST = 5;
const SOUTH = 6;

function shot(fields: Partial<SiegeShot> = {}): SiegeShot {
  return {
    ref: 1,
    munitionType: ROCK_MUNITION,
    burning: false,
    launchTick: 0,
    flightTicks: SIXTEEN_POINT_FLIGHT_TICKS,
    origin: { x: 2, y: 4 },
    aim: { x: 10, y: 4 },
    facing: EAST,
    ...fields,
  };
}

describe('the drawn lob', () => {
  it('leaves from the spoon, lands on the ground and peaks at mid-flight, higher on a longer shot', () => {
    const near = shot({ aim: { x: 6, y: 4 } });
    const far = shot();
    const path = shotPath(far, undefined);
    const to = tileToScreen(10, 4);
    const start = shotPoseAt(path, far, 0);
    expect(start).toEqual({ x: path.from.x, y: path.from.y, lift: path.fromLift });
    expect(start.lift).toBeGreaterThan(0);
    expect(shotPoseAt(path, far, SIXTEEN_POINT_FLIGHT_TICKS)).toEqual({ x: to.x, y: to.y, lift: 0 });
    // Before launch and past landing it holds the chord's ends.
    expect(shotPoseAt(path, far, -1)).toEqual(start);
    expect(shotPoseAt(path, far, SIXTEEN_POINT_FLIGHT_TICKS + 1).lift).toBe(0);
    const mid = shotPoseAt(path, far, SIXTEEN_POINT_FLIGHT_TICKS / 2);
    expect(mid.lift).toBeCloseTo(path.peak + start.lift / 2);
    expect(shotPoseAt(path, far, SIXTEEN_POINT_FLIGHT_TICKS / 4).lift).toBeLessThan(mid.lift);
    expect(path.peak).toBeGreaterThan(shotPath(near, undefined).peak);
  });

  it('rides from the ground height at the catapult to that at the landing, and clears a hill between', () => {
    const width = 16;
    const height = 8;
    const heights = new Array<number>(width * height).fill(0);
    const hill: ElevationField = makeElevationField(
      heights.map((_, i) => (i % width === 6 ? 250 : i % width >= 9 ? 40 : 0)),
      width,
      height,
    );
    const flight = shot();
    const path = shotPath(flight, hill);
    expect(path.fromLift).toBe(shotPath(flight, undefined).fromLift);
    expect(path.toLift).toBeGreaterThan(0);
    expect(shotPoseAt(path, flight, SIXTEEN_POINT_FLIGHT_TICKS).lift).toBeCloseTo(path.toLift);
    // Over the ridge the stone stays above the ground under it.
    const overRidge = shotPoseAt(path, flight, SIXTEEN_POINT_FLIGHT_TICKS / 2);
    expect(overRidge.lift).toBeGreaterThan(hill.liftAt(6, 4));
  });
});

describe('the spoon a stone leaves', () => {
  const anchor = tileToScreen(2, 4);
  const startAt = (facing: number | null) => shotPath(shot({ facing }), undefined).from;

  it('lies ahead of the catapult whichever way it faces, and over it when that is unknown', () => {
    expect(startAt(EAST).x).toBeGreaterThan(anchor.x);
    expect(startAt(WEST).x).toBeLessThan(anchor.x);
    expect(startAt(SOUTH_EAST).y).toBeGreaterThan(anchor.y);
    expect(startAt(SOUTH)).toEqual(startAt(SOUTH_EAST));
    expect(startAt(null).y).toBe(anchor.y);
  });
});

describe('particle frames', () => {
  it('turns a heading counter-clockwise from screen-down onto its valencies, as the arrow sheet is drawn', () => {
    const down = Math.PI / 2;
    expect(headingValency(down, 32)).toBe(0);
    expect(headingValency(0, 32)).toBe(8); // screen-east, a quarter turn counter-clockwise
    expect(headingValency(-Math.PI / 2, 32)).toBe(16); // screen-up
    expect(headingValency(Math.PI, 32)).toBe(24); // screen-west, from either side of the branch cut
    expect(headingValency(-Math.PI, 32)).toBe(24);
  });
});
