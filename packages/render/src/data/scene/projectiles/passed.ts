import { WATER_PLANE_SQUASH } from '../../effects/wake.js';
import { clamp01, lerp } from '../../math.js';
import { tileToScreen } from '../../projection/index.js';
import { type ProjectileArc, SHOT_STRIKE_HEIGHT_PX } from './arc.js';

/**
 * An arrow an agile body let by: from the height it would have struck him at it comes down behind him and
 * sticks in the ground. Open Northland's presentation, tuned by eye.
 */

/** The height (screen px) of the middle of an arrow stuck in the ground. */
export const STUCK_ARROW_LIFT_PX = 6;

/** How steeply it flies as it passes him and as it goes into the ground, from level. */
const PASSING_PITCH_RAD = (10 * Math.PI) / 180;
const STUCK_PITCH_RAD = (35 * Math.PI) / 180;
/** Screen y per unit of height, by the tilt that squashes the ground plane. */
const HEIGHT_SQUASH = Math.sqrt(1 - WATER_PLANE_SQUASH * WATER_PLANE_SQUASH);
/** The share of its length a stuck arrow leaves above the ground, and the least it is foreshortened to. */
const STUCK_LENGTH_SHARE = 0.8;
const MIN_FORESHORTENING = 0.5;

interface TilePoint {
  readonly x: number;
  readonly y: number;
}

/** An arrow as it draws: its screen angle (radians, y down) and its length as a share of a level one's. */
export interface ArrowSlant {
  readonly heading: number;
  readonly length: number;
}

/** How an arrow on its way over the ground from `from` to `at` (tile units) looks, nose down by `pitch`. */
function arrowSlant(from: TilePoint, at: TilePoint, pitch: number): ArrowSlant {
  const start = tileToScreen(from.x, from.y);
  const end = tileToScreen(at.x, at.y);
  const groundX = end.x - start.x;
  const groundY = (end.y - start.y) / WATER_PLANE_SQUASH;
  const level = Math.cos(pitch) / (Math.hypot(groundX, groundY) || 1);
  const x = groundX * level;
  const y = groundY * WATER_PLANE_SQUASH * level + Math.sin(pitch) * HEIGHT_SQUASH;
  return { heading: Math.atan2(y, x), length: Math.max(MIN_FORESHORTENING, Math.hypot(x, y)) };
}

/** How the arrow that came down at `at` from `from` stands in the ground. */
export function stuckArrowSlant(from: TilePoint, at: TilePoint): ArrowSlant {
  const { heading, length } = arrowSlant(from, at, STUCK_PITCH_RAD);
  return { heading, length: length * STUCK_LENGTH_SHARE };
}

/** The arc of an arrow at map-space `current`, on its way from `passed`, where it was let by, to `aim`. */
export function passedArc(current: TilePoint, passed: TilePoint, aim: TilePoint): ProjectileArc {
  const from = tileToScreen(passed.x, passed.y);
  const to = tileToScreen(aim.x, aim.y);
  const dx = aim.x - passed.x;
  const dy = aim.y - passed.y;
  const lengthSq = dx * dx + dy * dy;
  const p =
    lengthSq === 0 ? 1 : clamp01(((current.x - passed.x) * dx + (current.y - passed.y) * dy) / lengthSq);
  return {
    x: lerp(from.x, to.x, p),
    y: lerp(from.y, to.y, p),
    lift: lerp(SHOT_STRIKE_HEIGHT_PX, STUCK_ARROW_LIFT_PX, p),
    rotation: arrowSlant(passed, aim, lerp(PASSING_PITCH_RAD, STUCK_PITCH_RAD, p)).heading,
  };
}
