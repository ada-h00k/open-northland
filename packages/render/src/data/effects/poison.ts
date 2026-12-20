import { components } from '@open-northland/sim';

/** The strengths of poison the look tells apart, the sim's own marks. */
export const POISON_STRENGTH_STEPS = components.POISON_STRENGTH_STEPS;

/** The share of the sick green a poisoned layer takes: its floor, and what the strongest poison adds. Authored. */
const CAST_SHARE_MIN = 0.14;
const CAST_SHARE_GAIN = 0.2;
/** How much of its red and blue a layer loses at a full share, so it turns green and keeps its shading. Authored. */
const RED_LOSS = 0.6;
const BLUE_LOSS = 0.8;

/** A drawn body's poison strength as the sim keeps it (`DrawItem.poison`). */
export interface PoisonSource {
  readonly poison?: number;
}

/**
 * The tint a poisoned body's layers multiply by over `base`, deeper with the strength, or `base` itself
 * without poison. A tint costs the shader nothing, and a body standing still redraws nothing.
 */
export function poisonedTint(source: PoisonSource, base: number): number {
  const steps = Math.max(0, Math.min(Math.floor(source.poison ?? 0), POISON_STRENGTH_STEPS));
  if (steps === 0) return base;
  const share = CAST_SHARE_MIN + (CAST_SHARE_GAIN * steps) / POISON_STRENGTH_STEPS;
  return (
    lessened(base, RED_SHIFT, RED_LOSS * share) |
    (base & GREEN_MASK) |
    lessened(base, BLUE_SHIFT, BLUE_LOSS * share)
  );
}

const RED_SHIFT = 16;
const BLUE_SHIFT = 0;
const GREEN_MASK = 0x00ff00;

/** The `0xRRGGBB` channel of `colour` at `shift`, lessened by `loss` and left at its place. */
function lessened(colour: number, shift: number, loss: number): number {
  return Math.round(((colour >> shift) & 0xff) * (1 - loss)) << shift;
}
