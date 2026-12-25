import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { typeAllowed } from '../progression/index.js';
import { computerProfileOf } from './difficulty.js';
import { seatNation } from './herd.js';

/** Whether `player`'s seat may raise a house that calls sandstorms, by its nation, its map and its difficulty:
 *  such a seat keeps its holy oil for the house's priests. */
export function seatRaisesStormHouse(world: World, ctx: SystemContext, player: number): boolean {
  const nation = seatNation(world, player);
  if (nation === undefined) return false;
  const caps = computerProfileOf(world, player).buildingCaps;
  return ctx.content.buildings.some(
    (type) =>
      type.sandstorm !== undefined &&
      caps[type.id] !== 0 &&
      typeAllowed(world, ctx, player, nation, 'house', type.typeId),
  );
}
