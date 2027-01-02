import { Stockpile } from '../../../../components/index.js';
import type { AtomicEffect } from '../../../../core/atomic-effect.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { shelveSlaughterWare } from '../../../economy/production.js';
import { stockDepositsAt } from '../../../livestock/index.js';
import { trySettlerIdentity } from '../../../readviews/index.js';

/**
 * Put the goods the running slaughter clip names at this frame into the work house, the original's
 * `PUT_GOOD_IN_STOCK` event: it is gated on the worker being attached to the house, not on the ware being
 * discovered, so a settlement with no hunter still gets leather off its own cattle. Every unit is kept,
 * past the shelf's capacity if need be: the slaughter was begun with room for it.
 */
export function applyAtomicStockEvents(
  world: World,
  ctx: SystemContext,
  e: Entity,
  atomic: { readonly atomicId: number; readonly effect: AtomicEffect },
  clipTick: number,
): void {
  if (atomic.effect.kind !== 'slay') return;
  const farm = atomic.effect.farm;
  if (!world.has(farm, Stockpile)) return;
  const settler = trySettlerIdentity(world, ctx.content, e);
  if (settler === undefined) return;
  for (const good of stockDepositsAt(ctx, settler, atomic.atomicId, clipTick))
    shelveSlaughterWare(world, ctx, farm, e, good);
}
