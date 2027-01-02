import { BUILDING_KIND } from '@open-northland/data';
import { Building, Upgrading } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { LATE_GAME_FROM_TICKS } from '../../game-phase.js';
import { liftCommand, liftTarget } from '../../top-tier.js';
import { suppliedUpgrade } from './upgrade-supply.js';

/** Our rule: the computer player never leaves a warehouse below the top tier. One a paper or a lost base
 *  stood lower is upgraded straight to the highest tier the seat has enabled, once the store backs that bill
 *  ({@link suppliedUpgrade}), one at a time and from the late game, when the warehouse lane opens. The seat's
 *  base stays as it is: closed while it rose, the seat would have no hub. */
export function homeStoreLift(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  base: Entity,
): PlayerCommand | null {
  if (ctx.tick < LATE_GAME_FROM_TICKS) return null;
  const buildings = contentIndex(ctx.content).buildings;
  const stores = owned.filter(
    (e) => buildings.get(world.get(e, Building).buildingType)?.kind === BUILDING_KIND.storage,
  );
  if (stores.some((e) => world.has(e, Upgrading))) return null;
  for (const store of stores) {
    if (store === base) continue;
    const target = liftTarget(world, ctx, player, store);
    if (target === undefined) continue;
    const reach = suppliedUpgrade(world, ctx, player, owned, store, [target.typeId]);
    if (reach !== undefined) return liftCommand(store, target);
  }
  return null;
}
