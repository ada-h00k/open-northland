import { WATER_PLANE_SQUASH } from '../../effects/wake.js';
import { clamp01, lerp } from '../../math.js';
import { tileToScreen } from '../../projection/index.js';
import { type ProjectileArc, SHOT_STRIKE_HEIGHT_PX } from './arc.js';

/**
 * An arrow an agile body let by: from the height it would have struck him at it comes down behind him and
 * sticks in the ground. Open Northland's presentation, tuned by eye.
 */

/** The height (screen px) of the middle of an arrow stuck in the ground. */
export const STUCK_ARROW_LIFT_PX = 4;

/** How steeply it comes down, from level. */
const PITCH_RAD = (25 * Math.PI) / 180;
/** Screen y per unit of height, by the tilt that squashes the ground plane. */
const HEIGHT_SQUASH = Math.sqrt(1 - WATER_PLANE_SQUASH * WATER_PLANE_SQUASH);

interface TilePoint {
  readonly x: number;
  readonly y: number;
}

/** The screen angle (radians, y down) of an arrow that came down at `at` from `from`, both in tile units. */
export function stuckArrowHeading(from: TilePoint, at: TilePoint): number {
  const start = tileToScreen(from.x, from.y);
  const end = tileToScreen(at.x, at.y);
  const groundX = end.x - start.x;
  const groundY = (end.y - start.y) / WATER_PLANE_SQUASH;
  const length = Math.hypot(groundX, groundY) || 1;
  const level = Math.cos(PITCH_RAD) / length;
  return Math.atan2(
    groundY * WATER_PLANE_SQUASH * level + Math.sin(PITCH_RAD) * HEIGHT_SQUASH,
    groundX * level,
  );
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
    rotation: stuckArrowHeading(passed, aim),
  };
}
