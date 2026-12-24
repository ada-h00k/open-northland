import { systems } from '@open-northland/sim';

/** The headings one full turn of a hull is drawn at, numbered clockwise from straight up the screen. */
export const COMPASS_POINTS = 32;

/** The compass point of each render facing `0 SW, 1 W, 2 NW, 3 NE, 4 E, 5 SE, 6 S, 7 N`. */
const FACING_POINT: readonly number[] = [20, 24, 28, 4, 8, 12, 16, 0];
const POINTS_PER_FACING = COMPASS_POINTS / FACING_POINT.length;

export function facingPoint(facing: number): number {
  return FACING_POINT[facing] ?? 0;
}

/** Original behavior: a vehicle takes 2 ticks from one of its eight headings to the next and spreads that
 *  heading's turn frames over them. The sim swings a ship at the same pace, so the drawn hull keeps up. */
const TURN_POINTS_PER_TICK = POINTS_PER_FACING / systems.VEHICLE_TURN_TICKS_PER_DIRECTION;

/**
 * Ticks a hull under way holds its heading before it follows a course one facing off. A course a little
 * off the vertical alternates between columns and single diagonal legs, which turns the sim's hull away
 * for the 7 ticks such a leg takes over open water; following each would wag the ship. The sim turns
 * ahead of the corner it steers for, so the wait keeps the hull on its track. Tuned on sailed courses.
 */
const ZIGZAG_HOLD_TICKS = 8;

/** A drawn ship's swing from heading to heading, on render time in ticks. */
export interface HullTurn {
  /** The compass point the hull lies at, a fraction while it swings. */
  at: number;
  /** The point it last lay still on. */
  from: number;
  /** The point it swings to, and since when. */
  aim: number;
  aimedAt: number;
  /** The last time the ship was not under way. */
  restedAt: number;
  time: number;
}

/** A hull lying still at point `aim`, as a ship coming into view does. */
export function lyingHull(aim: number, time: number): HullTurn {
  return { at: aim, from: aim, aim, aimedAt: time, restedAt: time, time };
}

/** Swing `turn` on to `time`, the shorter way round to `aim` from wherever it lies. */
export function swingHull(turn: HullTurn, aim: number, underWay: boolean, time: number): void {
  const elapsed = time - turn.time;
  if (elapsed < 0) {
    // Time runs back only under another world, whose ship lies as it is.
    Object.assign(turn, lyingHull(aim, time));
    return;
  }
  turn.time = time;
  if (!underWay) turn.restedAt = time;
  if (aim !== turn.aim) {
    turn.aim = aim;
    turn.aimedAt = time;
  }
  const left = arc(turn.at, aim);
  if (left !== 0 && holdsCourse(turn)) return;
  const reach = elapsed * TURN_POINTS_PER_TICK;
  if (Math.abs(left) <= reach) {
    turn.at = aim;
    turn.from = aim;
    return;
  }
  turn.at = (turn.at + Math.sign(left) * reach + COMPASS_POINTS) % COMPASS_POINTS;
}

/** Whether the hull still waits out {@link ZIGZAG_HOLD_TICKS} on the heading it lies at. */
function holdsCourse(turn: HullTurn): boolean {
  return (
    turn.at === turn.from &&
    Math.abs(arc(turn.from, turn.aim)) <= POINTS_PER_FACING &&
    turn.aimedAt - turn.restedAt >= ZIGZAG_HOLD_TICKS &&
    turn.time - turn.aimedAt < ZIGZAG_HOLD_TICKS
  );
}

/** The points from `from` round to `to` the shorter way, clockwise positive. */
function arc(from: number, to: number): number {
  const half = COMPASS_POINTS / 2;
  return ((to - from + half + COMPASS_POINTS) % COMPASS_POINTS) - half;
}

/** The whole compass point whose frame draws the hull. */
export function drawnPoint(turn: HullTurn): number {
  return Math.round(turn.at) % COMPASS_POINTS;
}
