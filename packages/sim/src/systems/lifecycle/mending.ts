import { MEND_KINDS } from '@open-northland/data';
import { Health, healedOf, Mending, mendedOnTick } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { startMending } from '../equipment/index.js';

/**
 * Give every mending body its tick's share, up to a full pool, and drop each use that has run out; a body
 * still wounded then starts its next one. What poison spoils of a share is lost. Work scales with the mending
 * bodies.
 */
export function mendingSystem(world: World, ctx: SystemContext): void {
  for (const e of world.canonicalQuery(Mending)) {
    const held = world.get(e, Mending);
    const health = world.tryGet(e, Health);
    if (health === undefined || health.hitpoints <= 0) {
      world.remove(e, Mending);
      continue;
    }
    let given = 0;
    let ended = false;
    for (const kind of MEND_KINDS) {
      const use = held[kind];
      if (use === null) continue;
      given += mendedOnTick(use, healedOf(world, e, use.hitpoints), ctx.tick);
      if (use.until <= ctx.tick) ended = true;
    }
    if (given > 0 && health.hitpoints < health.max) {
      world.mut(e, Health).hitpoints = Math.min(health.max, health.hitpoints + given);
    }
    if (!ended) continue;
    const potion = held.potion !== null && held.potion.until > ctx.tick ? held.potion : null;
    const balm = held.balm !== null && held.balm.until > ctx.tick ? held.balm : null;
    if (potion === null && balm === null) world.remove(e, Mending);
    else world.add(e, Mending, { potion, balm });
    startMending(world, ctx, e);
  }
}
