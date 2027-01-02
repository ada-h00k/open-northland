import { type BurnSource, burnSteps } from './burning-bodies.js';
import { type FrostSource, packedFrost } from './frost.js';
import { type RageSource, rageLevel } from './rage.js';
import { SHOCK_COAT, type ShockSource, shockCoat } from './shock.js';

/**
 * The coats a body wears, packed into the one float the world batch carries for them (`aCoat`). From the
 * lowest: the frost (`packedFrost`), the rage's level in {@link RAGE_UNIT}, then the shock's coat or a fire's
 * light in {@link SHOCK_UNIT}. Keep the highest sum under 2^24, past which a 32-bit float drops whole
 * numbers.
 */
export const RAGE_UNIT = 16384;
const RAGE_LEVELS = 32;
export const SHOCK_UNIT = RAGE_UNIT * RAGE_LEVELS;

/** The coat of the skeleton that shows through a shocked body. */
export const BONES_COAT = SHOCK_COAT.bones * SHOCK_UNIT;

export type CoatSource = FrostSource & RageSource & ShockSource & BurnSource;

/** The `aCoat` value of a body at `time` ticks, or 0 for a bare one. */
export function packedCoats(source: CoatSource, time: number): number {
  return (
    packedFrost(source, time) + rageLevel(source, time) * RAGE_UNIT + litLevel(source, time) * SHOCK_UNIT
  );
}

/** The shock or the fire on a body: the lightning that holds it outshines its fire. */
function litLevel(source: CoatSource, time: number): number {
  if (source.shocked === true) return shockCoat(source, time);
  const steps = burnSteps(source, time);
  return steps === 0 ? 0 : SHOCK_COAT.bones + steps;
}
