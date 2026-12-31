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

/** Add each of `pcts` percent of a unit in turn to what `worker` is owed, and answer for each the whole units
 *  it completed. */
export function takeExtraParts(world: World, worker: Entity, pcts: readonly number[]): readonly number[] {
  let owed = creditOf(world, worker, 'extra');
  const due = pcts.map((pct) => {
    const before = Math.floor(owed / PERCENT);
    owed += Math.max(0, pct);
    return Math.floor(owed / PERCENT) - before;
  });
  keepCredit(world, worker, 'extra', owed % PERCENT);
  return due;
}

/** Add `pct` percent of a unit to what `worker` is owed and answer the whole units that come due. */
export function takeExtraUnits(world: World, worker: Entity, pct: number): number {
  return takeExtraParts(world, worker, [pct])[0] ?? 0;
}
