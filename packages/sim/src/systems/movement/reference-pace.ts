import { type Fixed, fx } from '../../core/fixed.js';
import { HALF_COLUMN } from '../../nav/world-metric.js';

/** Ticks of the reference human step: a rested, barefoot, unladen walker crossing land (roughness 2),
 *  one half-column. */
export const REFERENCE_STEP_TICKS = 8;

/** The reference human pace the separation approximations scale their caps by. */
export const REFERENCE_PACE_PER_TICK: Fixed = fx.div(HALF_COLUMN, fx.fromInt(REFERENCE_STEP_TICKS));
