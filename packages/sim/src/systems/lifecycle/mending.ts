import { Health, healedOf, Mending, mendingPerSecond } from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { startMending } from '../equipment/index.js';

/**
 * Give every mending body its second's share on the beat, up to a full pool, and drop the balm that is
 * used up; a body still wounded then starts its next use. What poison spoils of a share is lost. Work
 * scales with the mending bodies.
 */
export function mendingSystem(world: World, ctx: SystemContext): void {
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const e of world.canonicalQuery(Mending)) {
    const held = world.get(e, Mending);
    const health = world.tryGet(e, Health);
    if (health === undefined || health.hitpoints <= 0) {
      world.remove(e, Mending);
      continue;
    }
    const given = mendingPerSecond(held);
    if (health.hitpoints < health.max) {
      world.mut(e, Health).hitpoints = Math.min(health.max, health.hitpoints + healedOf(world, e, given));
    }
    if (given >= held.pending || held.secondsLeft <= 1) {
      world.remove(e, Mending);
      startMending(world, ctx, e);
    } else {
      const left = world.mut(e, Mending);
      left.pending = held.pending - given;
      left.secondsLeft = held.secondsLeft - 1;
    }
  }
}
