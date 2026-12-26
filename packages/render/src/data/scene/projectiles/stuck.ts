import { frac } from '../../effects/random.js';
import { WATER_PLANE_SQUASH } from '../../effects/wake.js';
import { tileToScreen } from '../../projection/index.js';

/**
 * An arrow an agile body dodged: from the height it would have struck him at it drops into the ground at
 * his feet and stands there. Open Northland's presentation, tuned by eye.
 */

/** How steeply it flies as it reaches him and as it stands in the ground, from level. */
const ARRIVING_PITCH_RAD = (10 * Math.PI) / 180;
const STUCK_PITCH_RAD = (40 * Math.PI) / 180;
/** Screen y per unit of height, by the tilt that squashes the ground plane. */
const HEIGHT_SQUASH = Math.sqrt(1 - WATER_PLANE_SQUASH * WATER_PLANE_SQUASH);
/** The share of its length a stuck arrow leaves above the ground, and the least it is foreshortened to. */
const STUCK_LENGTH_SHARE = 0.8;
const MIN_FORESHORTENING = 0.5;
/** Half the drawn arrow's length, from its middle to the head. */
const HALF_ARROW_PX = 14;
/** Where the head goes in: on an arc in front of his feet, this far from his middle and this much of a
 *  half circle left out at either end. In front, as one behind him would look run through him. */
const FEET_NEAR_PX = 8;
const FEET_FAR_PX = 13;
const ARC_MARGIN_RAD = Math.PI / 6;
/** Seed lanes of where on the arc an arrow goes in, so a volley does not stand on one spot. */
const ANGLE_LANE = 1;
const REACH_LANE = 2;

interface TilePoint {
  readonly x: number;
  readonly y: number;
}

/** How a stuck arrow draws. */
export interface StuckArrowLook {
  /** Its screen angle (radians, y down) and its length as a share of a level one's. */
  readonly heading: number;
  readonly length: number;
  /** The turn back from `heading` to the angle it arrived at. */
  readonly arriving: number;
  /** Screen px from the point it was aimed at to its middle, whose `lift` is over the ground its head is in. */
  readonly dx: number;
  readonly dy: number;
  readonly lift: number;
}

/** The look of arrow `projectile`, which was loosed at `from` and stands at `at` (tile units). */
export function stuckArrowLook(projectile: number, from: TilePoint, at: TilePoint): StuckArrowLook {
  const stuck = slant(from, at, STUCK_PITCH_RAD);
  const length = stuck.length * STUCK_LENGTH_SHARE;
  const angle = ARC_MARGIN_RAD + (Math.PI - 2 * ARC_MARGIN_RAD) * frac(projectile, ANGLE_LANE);
  const reach = FEET_NEAR_PX + (FEET_FAR_PX - FEET_NEAR_PX) * frac(projectile, REACH_LANE);
  return {
    heading: stuck.heading,
    length,
    arriving: turnBetween(stuck.heading, slant(from, at, ARRIVING_PITCH_RAD).heading),
    dx: Math.cos(angle) * reach - Math.cos(stuck.heading) * HALF_ARROW_PX * length,
    dy: Math.sin(angle) * reach * WATER_PLANE_SQUASH,
    lift: Math.sin(stuck.heading) * HALF_ARROW_PX * length,
  };
}

/** How an arrow over the ground from `from` to `at` looks on screen, nose down by `pitch`. */
function slant(from: TilePoint, at: TilePoint, pitch: number): { heading: number; length: number } {
  const start = tileToScreen(from.x, from.y);
  const end = tileToScreen(at.x, at.y);
  const groundX = end.x - start.x;
  const groundY = (end.y - start.y) / WATER_PLANE_SQUASH;
  const level = Math.cos(pitch) / (Math.hypot(groundX, groundY) || 1);
  const x = groundX * level;
  const y = groundY * WATER_PLANE_SQUASH * level + Math.sin(pitch) * HEIGHT_SQUASH;
  return { heading: Math.atan2(y, x), length: Math.max(MIN_FORESHORTENING, Math.hypot(x, y)) };
}

/** The shorter turn from `from` to `to`, radians. */
function turnBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}
