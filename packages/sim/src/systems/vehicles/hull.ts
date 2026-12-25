import { bearingOfPoint, doubledColumn, pointOfBearing } from '../../nav/compass.js';
import type { HalfCellNode } from '../../nav/halfcell.js';

// The outline of a ship on the water: a bar along its heading with rounded ends, in the pixels a hull is
// drawn in, the rows stretched to the reach they stand for. Every ship has one outline, since the drawn
// hulls differ by less than a node. Integer arithmetic, since it steers the sim.

/** The water a half column and a node row span (`nav/compass.ts`). */
const HALF_COLUMN_REACH = 17;
const ROW_REACH = 38;

/** Half a hull's length and beam, a little free water at its sides counted in. Observation of the ship
 *  frames: 290 to 350 px long seen from the side. */
const HULL_HALF_LENGTH = 150;
const HULL_HALF_BEAM = 55;
const AXIS_HALF_LENGTH = HULL_HALF_LENGTH - HULL_HALF_BEAM;

/** Sine of a compass point over a quarter turn, in parts of {@link AXIS_ONE}. */
const QUARTER_SINES: readonly number[] = [0, 200, 392, 569, 724, 851, 946, 1004, 1024];
const AXIS_ONE = 1024;
const QUARTER_POINTS = QUARTER_SINES.length - 1;
const FULL_POINTS = 4 * QUARTER_POINTS;

/** A hull lying on the water: its middle and its axis, from the middle to either end. */
export interface HullPose {
  readonly x: number;
  readonly y: number;
  readonly axisX: number;
  readonly axisY: number;
}

function sineOf(point: number): number {
  const p = ((point % FULL_POINTS) + FULL_POINTS) % FULL_POINTS;
  const half = p % (2 * QUARTER_POINTS);
  const sine = QUARTER_SINES[half <= QUARTER_POINTS ? half : 2 * QUARTER_POINTS - half] ?? 0;
  return p >= 2 * QUARTER_POINTS ? -sine : sine;
}

/** The axis of `reach` along compass point `point`: x east, y south. */
export function alongPoint(point: number, reach: number): { readonly x: number; readonly y: number } {
  return {
    x: Math.round((sineOf(point) * reach) / AXIS_ONE),
    y: Math.round((-sineOf(point + QUARTER_POINTS) * reach) / AXIS_ONE),
  };
}

export function waterX(node: HalfCellNode): number {
  return doubledColumn(node) * HALF_COLUMN_REACH;
}

export function waterY(node: HalfCellNode): number {
  return node.hy * ROW_REACH;
}

/** The node nearest a point of the water. */
export function nodeOfWater(x: number, y: number): HalfCellNode {
  const hy = Math.round(y / ROW_REACH);
  return { hx: Math.round((x / HALF_COLUMN_REACH - (hy & 1)) / 2), hy };
}

/** A hull with its middle at `x`, `y` lying on `bearing`. */
export function hullPose(x: number, y: number, bearing: number): HullPose {
  const axis = alongPoint(pointOfBearing(bearing), AXIS_HALF_LENGTH);
  return { x, y, axisX: axis.x, axisY: axis.y };
}

/** A hull lying on `node` at compass point `heading`. */
export function hullOnNode(node: HalfCellNode, heading: number): HullPose {
  return hullPose(waterX(node), waterY(node), bearingOfPoint(heading));
}

/** Whether two hulls touch, or lie less than `room` apart. */
export function hullsTouch(a: HullPose, b: HullPose, room = 0): boolean {
  const reach = 2 * HULL_HALF_BEAM + room;
  const far = 2 * AXIS_HALF_LENGTH + reach;
  if (Math.abs(a.x - b.x) > far || Math.abs(a.y - b.y) > far) return false;
  return (
    axesCross(a, b) ||
    nearAxis(a.x + a.axisX, a.y + a.axisY, b, reach) ||
    nearAxis(a.x - a.axisX, a.y - a.axisY, b, reach) ||
    nearAxis(b.x + b.axisX, b.y + b.axisY, a, reach) ||
    nearAxis(b.x - b.axisX, b.y - b.axisY, a, reach)
  );
}

/** Whether a hull whose middle passes `x`, `y` alongside `hull` would touch it. */
export function touchesAlongside(x: number, y: number, hull: HullPose): boolean {
  return nearAxis(x, y, hull, 2 * HULL_HALF_BEAM);
}

/** The farthest, across and along, the middle of a hull alongside `hull` lies from its own. */
export const ALONGSIDE_REACH = AXIS_HALF_LENGTH + 2 * HULL_HALF_BEAM;

/** Whether the point `x`, `y` lies within `reach` of `hull`'s axis. */
function nearAxis(x: number, y: number, hull: HullPose, reach: number): boolean {
  const dx = x - (hull.x - hull.axisX);
  const dy = y - (hull.y - hull.axisY);
  const ax = 2 * hull.axisX;
  const ay = 2 * hull.axisY;
  const along = dx * ax + dy * ay;
  const length2 = ax * ax + ay * ay;
  if (along <= 0) return dx * dx + dy * dy <= reach * reach;
  if (along >= length2) return (dx - ax) ** 2 + (dy - ay) ** 2 <= reach * reach;
  const across = dx * ay - dy * ax;
  return across * across <= reach * reach * length2;
}

function axesCross(a: HullPose, b: HullPose): boolean {
  return endsApart(a, b) && endsApart(b, a);
}

/** Whether the ends of `b`'s axis lie on opposite sides of the line through `a`'s. */
function endsApart(a: HullPose, b: HullPose): boolean {
  const side = (x: number, y: number): number => Math.sign(a.axisX * (y - a.y) - a.axisY * (x - a.x));
  return side(b.x + b.axisX, b.y + b.axisY) * side(b.x - b.axisX, b.y - b.axisY) <= 0;
}
