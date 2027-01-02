import type { Entity, World } from '../../ecs/world.js';
import { armedAtRange } from '../conflict/weapons.js';
import type { SystemContext } from '../context.js';
import { isFighter } from '../readviews/index.js';

// A fighter is a soldier, a hero or a fighting monster. Kept out of the folder's index, which stays free of
// the combat layer.

/** Whether `e` is a fighter not armed at range, whom a hand-to-hand draught (`isMeleeDraught`) goes to. */
export function isMeleeFighter(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  return isFighter(world, ctx.content, e) && !armedAtRange(world, ctx, e);
}

/** Whether `e` is a fighter armed at range, whom a burning-shots good such as Greek fire works for. */
export function isRangedFighter(world: World, ctx: Pick<SystemContext, 'content'>, e: Entity): boolean {
  return isFighter(world, ctx.content, e) && armedAtRange(world, ctx, e);
}
