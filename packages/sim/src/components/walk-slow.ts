import { defineComponent, type Entity, type World } from '../ecs/world.js';

/**
 * A body a weapon's shot slowed: until tick `until` it walks at `walkPacePct` percent of its pace, and
 * strikes, shoots and works as before. A new hit starts it again, so it never stacks.
 */
export const WalkSlow = defineComponent<{ until: number; walkPacePct: number }>('WalkSlow', 'settlers');

/** Slow `e`'s walk to `walkPacePct` percent until tick `until`. */
export function slowWalk(world: World, e: Entity, walkPacePct: number, until: number): void {
  world.add(e, WalkSlow, { until, walkPacePct });
}
