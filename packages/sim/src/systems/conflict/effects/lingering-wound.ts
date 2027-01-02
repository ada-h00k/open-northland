import { Health, type LingeringWound } from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Component, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { markStructureDamaged } from '../../economy/repair.js';
import { takeHitpoints } from '../../lifecycle/wound.js';
import { isUnharmable } from '../invulnerable.js';
import { creditKill } from '../kill.js';

/**
 * Take a second's share of `wound` off every body that bears it on the beat, and drop it once it is used up.
 * Armor does not count against it; a healing draught answers it as it answers any wound. A death is the kill
 * of whoever dealt it. Work scales with the bodies that bear it.
 */
export function drainLingeringWounds<W extends LingeringWound>(
  world: World,
  ctx: SystemContext,
  wound: Component<W>,
): void {
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const e of world.canonicalQuery(wound)) {
    const held = world.get(e, wound);
    const hitpoints = world.tryGet(e, Health)?.hitpoints ?? 0;
    if (hitpoints <= 0) continue;
    const taken = Math.min(held.perSecond, held.pending);
    if (!isUnharmable(world, ctx.content, e)) {
      // Divine Care takes the wound out with the death it wards off.
      if (takeHitpoints(world, ctx, e, taken, 'combat')) continue;
      markStructureDamaged(world, ctx, e);
      if (world.get(e, Health).hitpoints <= 0) {
        creditKill(world, ctx, held.by, held.player ?? undefined, e);
        continue;
      }
    }
    if (taken >= held.pending) world.remove(e, wound);
    else world.mut(e, wound).pending = held.pending - taken;
  }
}
