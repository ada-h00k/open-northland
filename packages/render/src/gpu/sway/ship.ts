import { COMPASS_POINTS } from '@open-northland/sim';
import { lerp } from '../../data/math.js';

/**
 * Artistic approximation, independent of sim state: a ship at sea rolls (a shear about its keel) and
 * heaves (a pixel lift) on a slow swell, harder the more way it has on, and heels out of a turn; the
 * original draws its ships rigid, and a moored ship lies still here too. Periods are ticks of the water
 * clock at the 12 Hz base rate.
 */

const ROLL_PERIOD_TICKS = 44;
const HEAVE_PERIOD_TICKS = 28;
const FULL_WAY_ROLL = 0.024;
const FULL_WAY_HEAVE_PX = 1.5;
const AT_REST_ROLL = 0.01;
const AT_REST_HEAVE_PX = 1;
/** Per-anchor phase offsets, radians per world pixel, so a fleet never rocks in step. */
const PHASE_PER_X = 0.013;
const PHASE_PER_Y = 0.009;
const TAU = Math.PI * 2;

export interface ShipSway {
  /** The roll, as the vegetation shear: the mast leans, the keel stays. */
  readonly shear: number;
  /** The heave, in world pixels, negative upward. */
  readonly dy: number;
}

/** The heel of a hull at its fastest swing, its mast leaning out of the turn. */
const TURN_HEEL = 0.035;

/**
 * The sway of a ship at (`x`, `y`) with `way` of its full way on, 0..1, swinging at `swing` of its fastest,
 * clockwise positive, while it lies on compass point `heading`. A heel shows as far as the hull lies up or
 * down the screen; across it, the mast leans toward the viewer or away.
 */
export function shipSway(
  tick: number,
  x: number,
  y: number,
  way: number,
  swing: number,
  heading: number,
): ShipSway {
  const phase = x * PHASE_PER_X + y * PHASE_PER_Y;
  const roll = lerp(AT_REST_ROLL, FULL_WAY_ROLL, way);
  const heave = lerp(AT_REST_HEAVE_PX, FULL_WAY_HEAVE_PX, way);
  const heel = TURN_HEEL * swing * way * Math.cos((heading / COMPASS_POINTS) * TAU);
  return {
    shear: roll * Math.sin((tick / ROLL_PERIOD_TICKS) * TAU + phase) + heel,
    dy: -heave * Math.abs(Math.sin((tick / HEAVE_PERIOD_TICKS) * TAU + phase)),
  };
}
