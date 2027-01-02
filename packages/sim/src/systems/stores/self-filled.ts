import { ownerOf, recordBuildingOutput, recordGoods } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { accessibleStockAmounts, setAccessibleStockAmount } from './inventory.js';
import { refillingGoodsOf } from './workplace.js';

/** Whether `store` gives `goodType` without end: a finished well or hive. */
export function givesWithoutEnd(
  world: World,
  ctx: Pick<SystemContext, 'content'>,
  store: Entity,
  goodType: number,
): boolean {
  return refillingGoodsOf(world, ctx, store).includes(goodType);
}

/** Count `units` a house brought with nobody at work in it, a self-filling shelf's or a home's tax, as its
 *  owner's and its own output. */
export function recordUnstaffedOutput(
  world: World,
  ctx: Pick<SystemContext, 'tick'>,
  house: Entity,
  goodType: number,
  units: number,
): void {
  recordGoods(world, ownerOf(world, house), 'goodsProduced', goodType, units);
  recordBuildingOutput(world, house, ctx.tick, goodType, units);
}

/** Take `units` of `goodType` off `store`'s shelf. A self-filling house makes them good at once, so its shelf
 *  reads the same afterwards and what it made is exactly what was taken. */
export function takeOffShelf(
  world: World,
  ctx: SystemContext,
  store: Entity,
  goodType: number,
  units: number,
): void {
  if (givesWithoutEnd(world, ctx, store, goodType)) {
    recordUnstaffedOutput(world, ctx, store, goodType, units);
    return;
  }
  const have = accessibleStockAmounts(world, store)?.get(goodType) ?? 0;
  setAccessibleStockAmount(world, store, goodType, have - units);
}
