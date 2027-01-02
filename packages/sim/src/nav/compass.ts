/**
 * The compass a vehicle's heading is kept on: 32 points clockwise from north, as many as a ship is drawn
 * at, each {@link BEARINGS_PER_POINT} bearings wide for a hull that swings between them. Integer
 * arithmetic only, since a bearing steers the sim.
 */
import type { HalfCellNode } from './halfcell.js';

/** The headings one full turn of a hull is drawn at. */
export const COMPASS_POINTS = 32;
export const BEARINGS_PER_POINT = 32;
export const BEARINGS_PER_TURN = COMPASS_POINTS * BEARINGS_PER_POINT;
const HALF_TURN = BEARINGS_PER_TURN / 2;
const QUARTER_TURN = BEARINGS_PER_TURN / 4;

/** A step's reach over the water a hull is drawn on, in screen pixels across: half a node column is 17 px,
 *  and a node row, 19 px down the screen, is foreshortened to half its reach. Observation of the ship
 *  frames: a diagonal hull lies along the 2:1 pixel diagonal. */
export const HALF_COLUMN_REACH = 17;
export const ROW_REACH = 38;

/** `atan(z) = pi/4 z + 0.273 z (1 - z)`, within a quarter degree over 0..1, in bearings: an eighth of a
 *  turn and the bulge over it, both in tenths. */
const EIGHTH_TURN_TENTHS = 1280;
const ARC_BULGE_TENTHS = 445;
const TENTHS = 10;
const RATIO_ONE = 1000;

/** The bearing of a heading `east` and `south` over the water; undefined for no heading at all. */
export function bearingOf(east: number, south: number): number | undefined {
  const across = Math.abs(east);
  const along = Math.abs(south);
  const long = Math.max(across, along);
  if (long === 0) return undefined;
  const ratio = Math.floor((Math.min(across, along) * RATIO_ONE) / long);
  const off = Math.floor(
    (ratio * (EIGHTH_TURN_TENTHS * RATIO_ONE + ARC_BULGE_TENTHS * (RATIO_ONE - ratio))) /
      (RATIO_ONE * RATIO_ONE * TENTHS),
  );
  if (along >= across) {
    const axis = south > 0 ? HALF_TURN : 0;
    return wrapBearing(axis + (east >= 0 === south <= 0 ? off : -off));
  }
  const axis = east > 0 ? QUARTER_TURN : HALF_TURN + QUARTER_TURN;
  return wrapBearing(axis + (east > 0 === south > 0 ? off : -off));
}

/** The bearing a hull takes to sail from `from` to `to`; undefined when they are one node. */
export function bearingBetween(from: HalfCellNode, to: HalfCellNode): number | undefined {
  return bearingOfNodes(doubledColumn(to) - doubledColumn(from), to.hy - from.hy);
}

/** {@link bearingOf} for a reach of `halfColumns` and `rows` on the half-cell lattice, on any common scale. */
export function bearingOfNodes(halfColumns: number, rows: number): number | undefined {
  return bearingOf(halfColumns * HALF_COLUMN_REACH, rows * ROW_REACH);
}

/** A node's column in half columns, odd rows shifted half a node east. */
export function doubledColumn(node: HalfCellNode): number {
  return 2 * node.hx + (node.hy & 1);
}

export function wrapBearing(bearing: number): number {
  return ((bearing % BEARINGS_PER_TURN) + BEARINGS_PER_TURN) % BEARINGS_PER_TURN;
}

/** The turn from bearing `from` to `to` the shorter way round, clockwise positive; a half turn is
 *  counterclockwise. */
export function bearingTurn(from: number, to: number): number {
  return wrapBearing(to - from + HALF_TURN) - HALF_TURN;
}

/** The compass point nearest `bearing`. */
export function pointOfBearing(bearing: number): number {
  return Math.round(bearing / BEARINGS_PER_POINT) % COMPASS_POINTS;
}

export function bearingOfPoint(point: number): number {
  return point * BEARINGS_PER_POINT;
}
