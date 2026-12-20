import type { Entity, World } from '../../ecs/world.js';
import { armedWith } from '../conflict/weapons.js';
import type { SystemContext } from '../context.js';
import { isFighter, isRangedWeapon } from '../readviews/index.js';

/** Whether `e` is one a burning-shots good such as Greek fire works for: a fighter armed at range. Kept
 *  out of the folder's index, which stays free of the combat layer. */
export function mayShootGreekFire(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  if (!isFighter(world, ctx.content, e)) return false;
  const armed = armedWith(world, ctx, e);
  return armed !== null && isRangedWeapon(armed.weapon);
}
