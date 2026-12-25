import { aiControlEntity, ComputerStrategy, type EconomicSide } from '../../components/index.js';
import type { World } from '../../ecs/world.js';

/** Whether the seat's economy leans on `side`; false before its strategy is decided. */
export function seatHasSide(world: World, player: number, side: EconomicSide): boolean {
  const carrier = aiControlEntity(world, player);
  const strategy = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy);
  return strategy?.economy.sides.includes(side) ?? false;
}
