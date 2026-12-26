import type { Entity, World } from '../../ecs/world.js';
import { armedAtRange } from '../conflict/weapons.js';
import type { SystemContext } from '../context.js';
import { isFighter } from '../readviews/index.js';

/** Whether `e` is one a hand-to-hand draught (`isMeleeDraught`) goes to: a fighter (soldier, hero or fighting
 *  monster) who is not armed at range. Kept out of the folder's index, which stays free of the combat layer. */
export function isMeleeFighter(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  return isFighter(world, ctx.content, e) && !armedAtRange(world, ctx, e);
}
