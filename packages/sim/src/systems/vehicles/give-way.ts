import {
  NODE_PROGRESS_FULL,
  Position,
  type ShipHelm,
  Vehicle,
  VehicleDrive,
  VehicleRoute,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { DeepReadonly, Entity, World } from '../../ecs/world.js';
import {
  BEARINGS_PER_TURN,
  bearingOf,
  bearingOfPoint,
  bearingTurn,
  pointOfBearing,
  wrapBearing,
} from '../../nav/compass.js';
import type { HalfCellNode } from '../../nav/halfcell.js';
import type { ContentContext } from '../context.js';
import { vehicleAnchor } from '../footprint/index.js';
import { isShipVehicle } from '../readviews/vehicles.js';
import { SHIP_FULL_WAY, shipCourse } from './helm.js';
import { alongPoint, type HullPose, hullPose, hullsTouch, nodeOfWater, waterX, waterY } from './hull.js';
import { type OpenWater, openLine } from './sea-course.js';

// Ships keep clear of each other (owner's choice; the original's pass through one another). Before each leg
// a ship looks along its track for a hull it would touch and, by the rules of the road, holds its course,
// steers round the other or slows and waits for it to pass. The one exception keeps a narrow strait or a
// full harbour from jamming for good: a ship that has waited out its patience pushes past. The values are an
// approximation tuned by eye.

/** How many legs ahead a ship keeps a lookout. */
const LOOKOUT_LEGS = 9;
/** The ticks a ship waits for its way to clear before it pushes past. */
export const SHIP_PATIENCE_TICKS = 72;
/** The ticks after which it steers round the ship it waits for, too, where the water lets it. */
const LONG_WAIT_TICKS = 18;
/** The least way another ship's progress is judged against, so one hardly moving looks a little ahead. */
const LEAST_JUDGED_WAY = Math.floor(SHIP_FULL_WAY / 4);

/** How far off the bow another ship still lies ahead, and how far apart two courses are head on. */
const AHEAD_TURN = Math.floor((7 * BEARINGS_PER_TURN) / 24);
const HEAD_ON_TURN = Math.floor((3 * BEARINGS_PER_TURN) / 8);

/** How far to the side of the other ship a detour passes, in water pixels: nearest first, and last the
 *  closest two hulls pass at, for a strait with no more room. */
const BERTHS_WIDE = [150, 200, 260, 330, 115] as const;
/** The least legs to a ship ahead that leave a detour room to turn out. */
const DETOUR_MIN_LEGS = 3;
/** With fewer legs than this to the other ship a detour may also sidestep from where the ship is. */
const SIDESTEP_LEGS = 5;
/** The legs past the other ship a detour looks for its track over. */
const DETOUR_REJOIN_LEGS = [40, 24, 16, 10, 6] as const;

/** The free water a ship means to leave between two hulls: its own swings wide of its track in a turn, and
 *  the other may change its course. Nearer than that already, it only keeps from touching. */
const SEA_ROOM = 35;

/** Water pixels to a side of the map squares ships are looked up by: over a lookout and a hull. */
const SQUARE_SIZE = 720;

/** A ship as the others see it this tick. */
interface Seen {
  readonly entity: Entity;
  readonly pose: HullPose;
  readonly bearing: number;
  /** Its track, and how far along it the ship is, in {@link NODE_PROGRESS_FULL} a leg; null for one lying
   *  still. */
  readonly track: readonly HalfCellNode[] | null;
  readonly at: number;
  readonly way: number;
  readonly held: boolean;
}

/** Another ship a lookout heeds, and the free water it means to leave to it. */
interface Heeded {
  readonly other: Seen;
  readonly room: number;
}

/** What a ship does about its lookout: `clear` sails on, `holds` lets it enter `legs` more, and `round`
 *  replaces its track from the node it is on. */
export type Lookout =
  | { readonly kind: 'clear' }
  | { readonly kind: 'holds'; readonly legs: number }
  | { readonly kind: 'round'; readonly nodes: readonly HalfCellNode[] };

const CLEAR: Lookout = { kind: 'clear' };

/** The ships afloat, by the square of water they lie in, as they were when the first ship of a tick
 *  looked out, but for the tracks taken since ({@link SeaTraffic.retake}). */
export class SeaTraffic {
  private readonly squares = new Map<string, Seen[]>();

  constructor(world: World, ctx: ContentContext) {
    const types = contentIndex(ctx.content).vehicles;
    for (const entity of world.canonicalQuery(Vehicle, Position)) {
      const type = types.get(world.get(entity, Vehicle).vehicleType);
      if (type === undefined || !isShipVehicle(type)) continue;
      const seen = seenShip(world, entity);
      if (seen === null) continue;
      const key = squareOf(seen.pose);
      const there = this.squares.get(key);
      if (there === undefined) this.squares.set(key, [seen]);
      else there.push(seen);
    }
  }

  /** Let the ships that look out later in the tick see the track `ship` has just taken, so two that meet do
   *  not both dodge at once, into each other. */
  retake(world: World, ship: Entity): void {
    const seen = seenShip(world, ship);
    if (seen === null) return;
    const there = this.squares.get(squareOf(seen.pose));
    const at = there?.findIndex((other) => other.entity === ship) ?? -1;
    if (there !== undefined && at >= 0) there[at] = seen;
  }

  /** The other ships within a lookout of `pose`. */
  near(ship: Entity, pose: HullPose): readonly Seen[] {
    const x = Math.floor(pose.x / SQUARE_SIZE);
    const y = Math.floor(pose.y / SQUARE_SIZE);
    const near: Seen[] = [];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const seen of this.squares.get(squareKey(x + dx, y + dy)) ?? []) {
          if (seen.entity !== ship) near.push(seen);
        }
      }
    }
    return near;
  }
}

function squareOf(pose: HullPose): string {
  return squareKey(Math.floor(pose.x / SQUARE_SIZE), Math.floor(pose.y / SQUARE_SIZE));
}

function squareKey(x: number, y: number): string {
  return `${x},${y}`;
}

function seenShip(world: World, ship: Entity): Seen | null {
  const { heading } = world.get(ship, Vehicle);
  const anchor = vehicleAnchor(world, ship);
  if (anchor === null) return null;
  const drive = world.tryGet(ship, VehicleDrive);
  const track = world.tryGet(ship, VehicleRoute)?.nodes;
  if (drive === undefined || drive.helm === null || track === undefined || drive.step >= track.length) {
    const bearing = drive?.helm?.bearing ?? bearingOfPoint(heading);
    const pose = hullPose(waterX(anchor), waterY(anchor), bearing);
    return { entity: ship, pose, bearing, track: null, at: 0, way: 0, held: false };
  }
  const { helm } = drive;
  const entered = (drive.step - 1) * NODE_PROGRESS_FULL;
  const at = drive.from === null ? entered : entered - NODE_PROGRESS_FULL + drive.progress;
  const { x, y } = alongTrack(track, at);
  return {
    entity: ship,
    pose: hullPose(x, y, helm.bearing),
    bearing: helm.bearing,
    track,
    at,
    way: helm.way,
    held: helm.waited > 0,
  };
}

/** The point `at` along `track`, {@link NODE_PROGRESS_FULL} a leg, in whole water pixels. */
function alongTrack(track: readonly HalfCellNode[], at: number): { readonly x: number; readonly y: number } {
  const last = track.length - 1;
  const i = Math.min(Math.max(Math.floor(at / NODE_PROGRESS_FULL), 0), last);
  const from = track[i] as HalfCellNode;
  const to = track[Math.min(i + 1, last)] as HalfCellNode;
  const share = at - i * NODE_PROGRESS_FULL;
  const between = (a: number, b: number): number => a + Math.round(((b - a) * share) / NODE_PROGRESS_FULL);
  return { x: between(waterX(from), waterX(to)), y: between(waterY(from), waterY(to)) };
}

/** The hull of a ship `at` along `track`, lying on the course there. */
function poseOn(track: readonly HalfCellNode[], at: number, bearing: number): HullPose {
  const { x, y } = alongTrack(track, at);
  const passed = Math.min(Math.floor(at / NODE_PROGRESS_FULL), track.length - 1);
  return hullPose(x, y, shipCourse(track, passed + 1, 0) ?? bearing);
}

/** Where `other` will lie once a ship at `way` has made `legs` legs. */
function poseAfter(other: Seen, legs: number, way: number): HullPose {
  if (other.track === null || other.way === 0) return other.pose;
  const made = Math.floor((legs * NODE_PROGRESS_FULL * other.way) / Math.max(way, LEAST_JUDGED_WAY));
  return poseOn(other.track, other.at + made, other.bearing);
}

type Rule = 'keeps' | 'rounds' | 'waits';

/** What a ship does about `other`, whose way it crosses. */
function ruleFor(ship: Seen, other: Seen): Rule {
  if (other.track === null) return 'rounds';
  const toOther = bearingOf(other.pose.x - ship.pose.x, other.pose.y - ship.pose.y) ?? ship.bearing;
  const off = bearingTurn(ship.bearing, toOther);
  if (Math.abs(off) > AHEAD_TURN) return 'keeps'; // coming up from astern, it keeps clear of this one
  if (other.held) return 'rounds'; // it lets another pass, and is no nearer to moving off
  const back = bearingTurn(other.bearing, toOther + BEARINGS_PER_TURN / 2);
  if (Math.abs(back) > AHEAD_TURN) return 'waits'; // it leads, or has crossed the bow
  if (Math.abs(bearingTurn(ship.bearing, other.bearing)) >= HEAD_ON_TURN) return 'rounds';
  return off > 0 ? 'waits' : 'keeps'; // the one to starboard has the way
}

/**
 * What `ship`, about to enter `track[step]` with `helm`, does about the hulls ahead. One that lies on its very
 * goal is no concern of it, nor one it touches already: neither could be kept clear of.
 */
export function lookOut(
  traffic: SeaTraffic,
  water: () => OpenWater,
  ship: Entity,
  track: readonly HalfCellNode[],
  step: number,
  helm: DeepReadonly<ShipHelm>,
): Lookout {
  const here = track[step - 1];
  if (here === undefined || step >= track.length) return CLEAR;
  const own: Seen = {
    entity: ship,
    pose: hullPose(waterX(here), waterY(here), helm.bearing),
    bearing: helm.bearing,
    track,
    at: (step - 1) * NODE_PROGRESS_FULL,
    way: helm.way,
    held: false,
  };
  const near = traffic.near(ship, own.pose);
  if (near.length === 0) return CLEAR;
  const end = poseOn(track, (track.length - 1) * NODE_PROGRESS_FULL, helm.bearing);
  const heeded: Heeded[] = [];
  for (const other of near) {
    if (hullsTouch(own.pose, other.pose) || (other.track === null && hullsTouch(end, other.pose))) continue;
    heeded.push({ other, room: hullsTouch(own.pose, other.pose, SEA_ROOM) ? 0 : SEA_ROOM });
  }
  const last = Math.min(LOOKOUT_LEGS, track.length - step);
  for (let legs = 1; legs <= last; legs++) {
    const pose = poseOn(track, own.at + legs * NODE_PROGRESS_FULL, helm.bearing);
    for (const { other, room } of heeded) {
      if (!hullsTouch(pose, poseAfter(other, legs, helm.way), room)) continue;
      const rule = ruleFor(own, other);
      if (rule === 'keeps' && legs > 1) continue;
      const roomToTurn = legs >= DETOUR_MIN_LEGS || helm.waited > 0;
      if ((rule === 'rounds' || helm.waited >= LONG_WAIT_TICKS) && roomToTurn) {
        const nodes = steerRound(water(), track, step - 1, own, other, heeded, legs);
        if (nodes !== null) return { kind: 'round', nodes };
      }
      return { kind: 'holds', legs: legsClearOf(track, own, other, legs) - 1 };
    }
  }
  return CLEAR;
}

/**
 * The first of `legs` legs of `track` on which `own` would lie across the water `other` is about to sail: a
 * ship giving way stops short of that, or the two would stand bow to beam and neither could go on. `legs`
 * for one already lying across it, which does best to clear it.
 */
function legsClearOf(track: readonly HalfCellNode[], own: Seen, other: Seen, legs: number): number {
  const sweep: HullPose[] = [other.pose];
  if (other.track !== null) {
    for (let leg = 1; leg <= LOOKOUT_LEGS; leg++)
      sweep.push(poseOn(other.track, other.at + leg * NODE_PROGRESS_FULL, other.bearing));
  }
  const across = (pose: HullPose): boolean => sweep.some((swept) => hullsTouch(pose, swept, SEA_ROOM));
  if (across(own.pose)) return legs;
  for (let leg = 1; leg < legs; leg++) {
    if (across(poseOn(track, own.at + leg * NODE_PROGRESS_FULL, own.bearing))) return leg;
  }
  return legs;
}

/**
 * A detour from `track[at]` round `other`, which `own` would touch in `legs` legs: past it to starboard, or
 * to port, as near as clears every ship in sight, and back onto the track. A ship close by may step aside
 * from its own place first. Null where no such water is open.
 */
function steerRound(
  water: OpenWater,
  track: readonly HalfCellNode[],
  at: number,
  own: Seen,
  other: Seen,
  heeded: readonly Heeded[],
  legs: number,
): readonly HalfCellNode[] | null {
  const here = track[at] as HalfCellNode;
  const quarter = BEARINGS_PER_TURN / 4;
  const course = shipCourse(track, at + 1, 0) ?? own.bearing;
  const beside = poseAfter(other, legs, own.way);
  const turns = (legs < SIDESTEP_LEGS ? [beside, own.pose] : [beside]).flatMap((about) =>
    BERTHS_WIDE.flatMap((wide) =>
      [quarter, -quarter].map((side) => {
        const out = alongPoint(pointOfBearing(wrapBearing(course + side)), wide);
        return nodeOfWater(about.x + out.x, about.y + out.y);
      }),
    ),
  );
  for (const turn of turns) {
    const outward = openLine(water, here, turn);
    if (outward === null || outward.length === 0) continue;
    for (const past of DETOUR_REJOIN_LEGS) {
      const back = Math.min(at + legs + past, track.length - 1);
      const inward = openLine(water, turn, track[back] as HalfCellNode);
      if (inward === null) continue;
      const nodes = [...outward, ...inward, ...track.slice(back + 1)];
      if (staysClear([here, ...nodes], outward.length + LOOKOUT_LEGS, own, heeded)) return nodes;
    }
  }
  return null;
}

/** Whether a ship as `own` keeps clear of `heeded` over the first `legs` legs of `track`. */
function staysClear(
  track: readonly HalfCellNode[],
  legs: number,
  own: Seen,
  heeded: readonly Heeded[],
): boolean {
  for (let made = 2; made <= Math.min(legs, track.length - 1); made++) {
    const pose = poseOn(track, made * NODE_PROGRESS_FULL, own.bearing);
    if (heeded.some(({ other, room }) => hullsTouch(pose, poseAfter(other, made, own.way), room)))
      return false;
  }
  return true;
}
