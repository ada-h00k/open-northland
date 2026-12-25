import {
  NODE_PROGRESS_FULL,
  type ShipHelm,
  Vehicle,
  VehicleDrive,
  WALK_DIRECTION,
  type WalkDirection,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import {
  BEARINGS_PER_TURN,
  bearingBetween,
  bearingOfNodes,
  bearingOfPoint,
  bearingTurn,
  doubledColumn,
  pointOfBearing,
  wrapBearing,
} from '../../nav/compass.js';
import { type HalfCellNode, positionOfNode } from '../../nav/halfcell.js';
import { headingToward } from '../movement/turning.js';

/** The ticks a vehicle takes to swing through one step of the eight-heading ring, original behavior; a
 *  human takes 1. */
export const VEHICLE_TURN_TICKS_PER_DIRECTION = 2;

/**
 * The heading a vehicle faces along a step, the screen octant a walker would face: E or W along a row,
 * NE, SE, SW or NW across one, and N or S on a column step. A zero step keeps east.
 */
export function facingOfStep(from: HalfCellNode, to: HalfCellNode): WalkDirection {
  return headingToward(positionOfNode(from.hx, from.hy), positionOfNode(to.hx, to.hy)) ?? WALK_DIRECTION.E;
}

// A ship has weight (owner's choice; the original pivots every vehicle on its node and drives it at one
// pace): its hull swings toward the course at a limited rate that builds up and eases off, it gathers and
// loses way slowly, and it loses way while it turns. The course is the line through the track a few legs
// behind the ship and a few legs ahead, so the hull lies along the curve the renderer draws through the
// lattice's corners. The values are an approximation tuned by eye.

/** How many legs of the track a ship's course is read over on either side of it. The drawn track is
 *  rounded over the same stretch. */
export const SHIP_COURSE_LEGS = 4;

/** The nodes behind it a ship's track keeps for its course: the stretch above and the leg under way. */
export const SHIP_TRAIL_NODES = SHIP_COURSE_LEGS + 2;

/** The fastest a hull swings, in bearings a tick: a half turn in about three seconds. */
export const SHIP_SWING_MAX = 14;
/** The swing a hull gains in one tick. */
const SHIP_SWING_GAIN = 2;
/** A hull within this many ticks' swing of its course eases off. */
const SHIP_SWING_EASE_TICKS = 5;
/** A hull lying steady holds its bearing until the course is this far off it, two thirds of a compass
 *  point, then swings to within the nearer bound: the steps of a line off the lattice's own directions
 *  shift the course read over them by about half a point. */
const SHIP_COURSE_SLACK = 22;
const SHIP_COURSE_MET = 6;

/** A ship's way at full speed: a tick adds the leg's whole increment. */
export const SHIP_FULL_WAY = 1000;
/** The way a ship gathers and loses in one tick: about three seconds to full, half that to a stop. */
const SHIP_WAY_GAIN = 28;
const SHIP_WAY_LOSS = 55;
/** The way a ship keeps with its hull far off its course, swinging round almost on the spot. */
const SHIP_STEERAGE_WAY = 70;
/** How far a hull lies off its course before it loses way, and where it is down to steerage way. */
const SHIP_FULL_WAY_LAG = Math.floor(BEARINGS_PER_TURN / 20);
const SHIP_STEERAGE_LAG = Math.floor((3 * BEARINGS_PER_TURN) / 8);
/** The way a hull at its fastest swing loses to the turn itself. */
const SHIP_TURN_DRAG = 250;
/** The way a ship brakes to at its goal, and the legs it brakes over. */
const SHIP_LANDFALL_WAY = 220;
const SHIP_LANDFALL_LEGS = 3;

/** The helm of a ship starting a drive from rest, its hull on compass point `heading`. */
export function restingHelm(heading: number): ShipHelm {
  return { bearing: bearingOfPoint(heading), swing: 0, way: 0, holdsAt: null, waited: 0 };
}

/**
 * The bearing of a ship's course `progress` along the leg onto `track[entered]`: from the point
 * {@link SHIP_COURSE_LEGS} legs behind it on its track to the one as far ahead, either end stopping at the
 * track's. Undefined where the track doubles back onto itself.
 */
export function shipCourse(
  track: readonly HalfCellNode[],
  entered: number,
  progress: number,
): number | undefined {
  const last = track.length - 1;
  const node = (i: number): HalfCellNode => track[Math.min(Math.max(i, 0), last)] as HalfCellNode;
  const between = (a: number, b: number): number => a * NODE_PROGRESS_FULL + (b - a) * progress;
  const behind = entered - 1 - SHIP_COURSE_LEGS;
  const ahead = entered - 1 + SHIP_COURSE_LEGS;
  const across =
    between(doubledColumn(node(ahead)), doubledColumn(node(ahead + 1))) -
    between(doubledColumn(node(behind)), doubledColumn(node(behind + 1)));
  const rows = between(node(ahead).hy, node(ahead + 1).hy) - between(node(behind).hy, node(behind + 1).hy);
  return bearingOfNodes(across, rows);
}

/** Swing a live `helm`'s hull one tick toward `course`; returns how far off it the hull still lies. */
export function swingHull(world: World, e: Entity, helm: ShipHelm, course: number): number {
  const lag = bearingTurn(helm.bearing, course);
  const off = Math.abs(lag);
  if (!settlesOnCourse(helm, course)) {
    helm.swing = 0;
    return off;
  }
  const eased = Math.min(SHIP_SWING_MAX, Math.ceil(off / SHIP_SWING_EASE_TICKS));
  const wanted = Math.sign(lag) * eased;
  const gain = Math.min(Math.max(wanted - helm.swing, -SHIP_SWING_GAIN), SHIP_SWING_GAIN);
  helm.swing += gain;
  helm.bearing = wrapBearing(helm.bearing + helm.swing);
  const point = pointOfBearing(helm.bearing);
  if (world.get(e, Vehicle).heading !== point) world.mut(e, Vehicle).heading = point;
  return Math.abs(bearingTurn(helm.bearing, course));
}

/** Whether a hull has yet to swing onto `course`: well off it, or on its way there. */
export function settlesOnCourse(helm: Readonly<ShipHelm>, course: number): boolean {
  const off = Math.abs(bearingTurn(helm.bearing, course));
  return helm.swing === 0
    ? off > SHIP_COURSE_SLACK
    : off > SHIP_COURSE_MET || Math.abs(helm.swing) > SHIP_SWING_GAIN;
}

/** The most way a hull lying `off` its course keeps. */
function wayOffCourse(off: number): number {
  if (off <= SHIP_FULL_WAY_LAG) return SHIP_FULL_WAY;
  if (off >= SHIP_STEERAGE_LAG) return SHIP_STEERAGE_WAY;
  const share =
    ((SHIP_FULL_WAY - SHIP_STEERAGE_WAY) * (off - SHIP_FULL_WAY_LAG)) /
    (SHIP_STEERAGE_LAG - SHIP_FULL_WAY_LAG);
  return SHIP_FULL_WAY - Math.floor(share);
}

/** The most way a ship keeps `left` progress before its goal. */
function landfallWay(left: number): number {
  const braking = SHIP_LANDFALL_LEGS * NODE_PROGRESS_FULL;
  if (left >= braking) return SHIP_FULL_WAY;
  return SHIP_LANDFALL_WAY + Math.floor(((SHIP_FULL_WAY - SHIP_LANDFALL_WAY) * left) / braking);
}

/** Let a ship's way run off toward `target`, or gather it. */
function easeWay(helm: ShipHelm, target: number): void {
  helm.way =
    helm.way < target
      ? Math.min(target, helm.way + SHIP_WAY_GAIN)
      : Math.max(target, helm.way - SHIP_WAY_LOSS);
}

/**
 * One tick of a ship's leg onto the node its drive entered last on `track`: the hull swings toward the
 * course, the way eases toward the most the hull's lie, its swing and the goal ahead allow, and the leg
 * gains its increment scaled by that way. A leg just `entered` that leads astern drops the way at once, so
 * a ship turning about on the spot never runs backwards at speed. Clears `from` once the leg is complete,
 * and leaves what it sailed past the node to the next leg, so the pace stays even across nodes.
 */
export function sailLeg(world: World, e: Entity, track: readonly HalfCellNode[], entered: boolean): void {
  const drive = world.mut(e, VehicleDrive);
  const { helm } = drive;
  if (helm === null) throw new Error(`vehicle ${e} sails without a helm`);
  const node = drive.step - 1;
  const off = swingHull(world, e, helm, shipCourse(track, node, drive.progress) ?? helm.bearing);
  const from = track[node - 1];
  const to = track[node];
  const leg = from === undefined || to === undefined ? undefined : bearingBetween(from, to);
  const astern = leg === undefined ? 0 : Math.abs(bearingTurn(helm.bearing, leg));
  const lie = Math.min(wayOffCourse(off), astern >= SHIP_STEERAGE_LAG ? SHIP_STEERAGE_WAY : SHIP_FULL_WAY);
  if (entered && astern >= SHIP_STEERAGE_LAG) helm.way = Math.min(helm.way, lie);
  const drag = Math.floor((SHIP_TURN_DRAG * Math.abs(helm.swing)) / SHIP_SWING_MAX);
  const end = Math.min(track.length, helm.holdsAt ?? track.length);
  const left = Math.max(0, end - drive.step) * NODE_PROGRESS_FULL + NODE_PROGRESS_FULL - drive.progress;
  easeWay(helm, Math.min(lie, SHIP_FULL_WAY - drag, landfallWay(left)));
  drive.progress += Math.floor((drive.increment * helm.way) / SHIP_FULL_WAY);
  if (drive.progress >= NODE_PROGRESS_FULL) {
    drive.from = null;
    drive.progress = drive.step < end ? drive.progress - NODE_PROGRESS_FULL : 0;
  }
}

/** One tick of a ship standing on a node, losing its way while its hull swings onto `course`. */
export function settleHull(world: World, e: Entity, course: number): void {
  const drive = world.mut(e, VehicleDrive);
  const { helm } = drive;
  if (helm === null) return;
  drive.progress = 0;
  easeWay(helm, 0);
  swingHull(world, e, helm, course);
}
