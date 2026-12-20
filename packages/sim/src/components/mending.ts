import { defineComponent } from '../ecs/world.js';

/**
 * A healing balm at work in a wounded body. Our rule, not the original's: `pending` hitpoints are still to
 * be given back, evenly over the `secondsLeft`.
 */
export const Mending = defineComponent<{ pending: number; secondsLeft: number }>('Mending', 'combat');

/** The hitpoints the next second of a balm gives back. */
export function mendingPerSecond(mending: {
  readonly pending: number;
  readonly secondsLeft: number;
}): number {
  return Math.ceil(mending.pending / Math.max(1, mending.secondsLeft));
}
