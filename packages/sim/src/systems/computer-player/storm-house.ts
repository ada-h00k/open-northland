import { aiControlEntity, ComputerStrategy, type EconomicSide } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { typeAllowed } from '../progression/index.js';
import type { ComputerProfile } from './difficulty.js';
import { seatNation } from './herd.js';

/** What a seat's land must give for the storm's house: the oil's mushrooms and the gold of its bill. */
const STORM_SIDES: readonly EconomicSide[] = ['healingLine', 'goldLine'];

/** Whether `player`'s seat may raise a house that calls sandstorms, by its nation, its map, its difficulty
 *  `profile` and its land, which needs room beside {@link STORM_SIDES}. Such a seat builds toward the house
 *  and keeps its holy oil for the priests; false before its strategy is decided. */
export function seatRaisesStormHouse(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): boolean {
  const carrier = aiControlEntity(world, player);
  const sides = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.economy.sides;
  if (sides === undefined || sides.includes('noRoom') || !STORM_SIDES.every((side) => sides.includes(side)))
    return false;
  const nation = seatNation(world, player);
  if (nation === undefined) return false;
  return ctx.content.buildings.some(
    (type) =>
      type.sandstorm !== undefined &&
      profile.buildingCaps[type.id] !== 0 &&
      typeAllowed(world, ctx, player, nation, 'house', type.typeId),
  );
}
