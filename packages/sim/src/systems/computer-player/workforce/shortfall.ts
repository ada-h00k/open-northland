import type { BuildingType } from '@open-northland/data';
import { meanHeldLately } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isEdibleFoodIn } from '../../readviews/index.js';
import { SITES_GROW_FROM_TICKS } from '../game-phase.js';
import { seatNation } from '../herd.js';
import { bagUseOf } from './bag-users.js';
import { enabledProducts } from './craft-goods.js';
import { foodRunsShort } from './food.js';
import { shelvesTaking } from './supply.js';

/** From when a seat adds hands and houses for want of food (authored), with its third construction site: before, the
 *  first house of each kind takes every man and every good, and four matches gave 5 people fewer by game minute 50. */
const FOOD_GROWS_FROM_TICKS = SITES_GROW_FROM_TICKS;

/** The minutes a good's stock is read over (authored): past the dip between two harvests or two rounds of a
 *  porter. */
const STOCK_READ_MINUTES = 5;

/**
 * Whether the seat's houses of a food or drink chain's `type` make too little: its food runs short
 * ({@link foodRunsShort}), nothing another house makes for them does, or more hands here would only share it out,
 * and their own product does: a food at once, a good other houses work up once their shelves stand under half
 * full, and one for the bag while more men go without than lie in store.
 */
export function makesTooLittle(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  type: BuildingType,
): boolean {
  if (ctx.tick < FOOD_GROWS_FROM_TICKS) return false;
  const { mergedRecipeByBuilding, selfFilledGoods } = contentIndex(ctx.content);
  const held = (good: number): number => meanHeldLately(world, player, good, STOCK_READ_MINUTES);
  const shelvesBare = (good: number): boolean =>
    held(good) < Math.floor(shelvesTaking(world, ctx, owned, good) / 2);
  const inputs = mergedRecipeByBuilding.get(type.typeId)?.inputs ?? [];
  if (inputs.some(({ goodType }) => !selfFilledGoods.has(goodType) && shelvesBare(goodType))) return false;
  const lacking = enabledProducts(world, ctx, player, seatNation(world, player), type).some((good) => {
    if (isEdibleFoodIn(ctx.content, good) || shelvesBare(good)) return true;
    const { users, carrying } = bagUseOf(world, ctx, player, good);
    return held(good) < users - carrying;
  });
  return lacking && foodRunsShort(world, ctx, player, owned);
}
