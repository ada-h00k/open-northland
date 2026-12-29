import { WorkCredit, type WorkCreditState } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';

/** What `worker`'s bonuses of one `kind` have left over ({@link WorkCredit}). */
export function creditOf(world: World, worker: Entity, kind: keyof WorkCreditState): number {
  return world.tryGet(worker, WorkCredit)?.[kind] ?? 0;
}

/** Keep `value` as what `worker` has left over of `kind`. */
export function keepCredit(world: World, worker: Entity, kind: keyof WorkCreditState, value: number): void {
  if (creditOf(world, worker, kind) === value) return;
  const held = world.tryMut(worker, WorkCredit);
  if (held === undefined) {
    world.add(worker, WorkCredit, { strokes: 0, extra: 0, trips: 0, walked: 0, sincePost: 0, [kind]: value });
  } else held[kind] = value;
}

const PERCENT = 100;

/** Add `pct` percent of a unit to what `worker` is owed and answer the whole units that come due. */
export function takeExtraUnits(world: World, worker: Entity, pct: number): number {
  const owed = creditOf(world, worker, 'extra') + Math.max(0, pct);
  keepCredit(world, worker, 'extra', owed % PERCENT);
  return Math.floor(owed / PERCENT);
}
