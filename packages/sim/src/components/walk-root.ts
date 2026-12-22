import { defineComponent, type Entity, type World } from '../ecs/world.js';

/**
 * A body a thrown good rooted to the spot: until tick `until` it takes no walking step, though it still
 * strikes, shoots and works where it stands. A walk it was on waits and goes on after it, order and all.
 * A new hit starts it again, so it never stacks.
 */
export const WalkRoot = defineComponent<{ until: number }>('WalkRoot', 'settlers');

/** Root `e` to the spot until tick `until`. */
export function rootWalk(world: World, e: Entity, until: number): void {
  world.add(e, WalkRoot, { until });
}

/** Whether a root holds `e` on `tick`. */
export function isRooted(world: World, e: Entity, tick: number): boolean {
  const root = world.tryGet(e, WalkRoot);
  return root !== undefined && tick < root.until;
}

/** Take a root that has run out off walker `e`. A body that stands keeps its spent one until it next
 *  walks, so a reader asks {@link isRooted}, not whether there is a root. */
export function dropSpentRoot(world: World, e: Entity, tick: number): void {
  const root = world.tryGet(e, WalkRoot);
  if (root !== undefined && tick >= root.until) world.remove(e, WalkRoot);
}
