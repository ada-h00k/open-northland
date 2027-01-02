import type { MendKind } from '@open-northland/data';
import { defineComponent } from '../ecs/world.js';

/** One use of a healing good at work: its `hitpoints` come back evenly, tick by tick, from the one after
 *  `startedAt` to `until`. */
export interface MendingUse {
  readonly hitpoints: number;
  readonly startedAt: number;
  readonly until: number;
}

/** The healing at work in a wounded body, at most one use of each kind, and the kinds side by side. Our rule,
 *  not the original's. */
export const Mending = defineComponent<{ readonly [K in MendKind]: MendingUse | null }>('Mending', 'combat');

/** What of `hitpoints`, all that `use` gives its body, comes back on `tick`: whole ones that add up to them. */
export function mendedOnTick(use: MendingUse, hitpoints: number, tick: number): number {
  return mendedBy(use, hitpoints, tick) - mendedBy(use, hitpoints, tick - 1);
}

function mendedBy({ startedAt, until }: MendingUse, hitpoints: number, tick: number): number {
  const passed = Math.max(0, Math.min(tick, until) - startedAt);
  return Math.trunc((hitpoints * passed) / (until - startedAt));
}
