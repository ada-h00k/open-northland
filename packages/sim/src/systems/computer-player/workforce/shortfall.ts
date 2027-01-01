import type { BuildingType } from '@open-northland/data';
import { meanHeldLately } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isEdibleFoodIn } from '../../readviews/index.js';
import { seatNation } from '../herd.js';
import { bagUseOf } from './bag-users.js';
import { enabledProducts, recipeAt } from './craft-goods.js';
import { shelvesTaking } from './supply.js';

/** The minutes a good's stock is read over (authored): past the dip between two harvests or two rounds of a
 *  porter. */
const STOCK_READ_MINUTES = 5;

/**
 * Whether the houses of a food or drink chain's `type` make too little on a seat whose food runs short
 * (`foodRunsShort`, `food.ts`): one of their products the seat may make runs short, and nothing another house makes
 * for it does, or more hands here would only share that out. A food is short at once, a good other houses work up once
 * their shelves stand under half full, and one for the bag while more men go without than lie in store.
 */
export function makesTooLittle(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  type: BuildingType,
): boolean {
  const { mergedRecipeByBuilding, selfFilledGoods } = contentIndex(ctx.content);
  const held = (good: number): number => meanHeldLately(world, player, good, STOCK_READ_MINUTES);
  const shelvesBare = (good: number): boolean =>
    held(good) < Math.floor(shelvesTaking(world, ctx, owned, good) / 2);
  const tribe = seatNation(world, player);
  // A good made without a recipe of its own, as the meat of an animal farm, takes what the whole house does.
  const wholeHouse = mergedRecipeByBuilding.get(type.typeId)?.inputs ?? [];
  const fed = (good: number): boolean =>
    (recipeAt({ world, ctx, tribe }, type, good)?.inputs ?? wholeHouse).every(
      ({ goodType }) => selfFilledGoods.has(goodType) || !shelvesBare(goodType),
    );
  return enabledProducts(world, ctx, player, tribe, type).some((good) => {
    if (!fed(good)) return false;
    if (isEdibleFoodIn(ctx.content, good) || shelvesBare(good)) return true;
    const { users, carrying } = bagUseOf(world, ctx, player, good);
    return held(good) < users - carrying;
  });
}
