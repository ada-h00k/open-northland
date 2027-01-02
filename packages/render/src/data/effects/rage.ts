import { TICKS_PER_SECOND } from '@open-northland/sim';

/** A drawn body's rage phase as the sim keeps it (`DrawItem.rage`). */
export interface RageSource {
  readonly rage?: 'raging' | 'spent';
}

/** The glow levels a raging body pulses through, 1..RAGE_GLOW_STEPS; the next value marks a spent body. */
export const RAGE_GLOW_STEPS = 15;
export const RAGE_SPENT = RAGE_GLOW_STEPS + 1;
/** The glow never drops below this share, so a raging body always reads as red. Authored. */
const GLOW_FLOOR = 0.45;
/** One heartbeat of the glow, in ticks. Authored. */
const PULSE_TICKS = (TICKS_PER_SECOND * 3) / 4;

/** A body's rage at `time` ticks: a pulsing glow level while it rages, {@link RAGE_SPENT} after, or 0
 *  outside a rage. */
export function rageLevel(source: RageSource, time: number): number {
  if (source.rage === undefined) return 0;
  if (source.rage === 'spent') return RAGE_SPENT;
  const beat = (1 + Math.sin((2 * Math.PI * time) / PULSE_TICKS)) / 2;
  const level = Math.round((GLOW_FLOOR + (1 - GLOW_FLOOR) * beat) * RAGE_GLOW_STEPS);
  return Math.max(1, level);
}
