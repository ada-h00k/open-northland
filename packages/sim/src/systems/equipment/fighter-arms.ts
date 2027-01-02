import type { LineArms } from '@open-northland/data';
import type { Entity, World } from '../../ecs/world.js';
import { armedAtRange } from '../conflict/weapons.js';
import type { SystemContext } from '../context.js';
import { isFighter } from '../readviews/index.js';

/** Whether `e` is a fighter (a soldier, a hero or a fighting monster) armed as `arms` says. Kept out of the
 *  folder's index, which stays free of the combat layer. */
export function isFighterArmed(
  world: World,
  ctx: Pick<SystemContext, 'content'>,
  e: Entity,
  arms: LineArms,
): boolean {
  if (!isFighter(world, ctx.content, e)) return false;
  return arms === 'any' || armedAtRange(world, ctx, e) === (arms === 'ranged');
}
