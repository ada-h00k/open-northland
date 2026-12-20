import { TICKS_PER_SECOND } from '@open-northland/sim';

/** A drawn body's rage phase as the sim keeps it (`DrawItem.rage`). */
export interface RageSource {
  readonly rage?: 'raging' | 'spent';
}

/** The packed frost value's span (`packedFrost`): a rage rides above it in the same `aFrost` slot. */
export const RAGE_UNIT = 16384;
/** The glow levels a raging body pulses through, 1..RAGE_GLOW_STEPS; the next value marks a spent body. */
export const RAGE_GLOW_STEPS = 15;
export const RAGE_SPENT = RAGE_GLOW_STEPS + 1;
/** The glow never drops below this share, so a raging body always reads as red. Authored. */
const GLOW_FLOOR = 0.45;
/** One heartbeat of the glow, in ticks. Authored. */
const PULSE_TICKS = (TICKS_PER_SECOND * 3) / 4;

/** The rage part of a body's `aFrost` value at `time` ticks: a pulsing glow level while it rages, the
 *  spent mark after, or 0 outside a rage. */
export function packedRage(source: RageSource, time: number): number {
  if (source.rage === undefined) return 0;
  if (source.rage === 'spent') return RAGE_SPENT * RAGE_UNIT;
  const beat = (1 + Math.sin((2 * Math.PI * time) / PULSE_TICKS)) / 2;
  const level = Math.round((GLOW_FLOOR + (1 - GLOW_FLOOR) * beat) * RAGE_GLOW_STEPS);
  return Math.max(1, level) * RAGE_UNIT;
}
