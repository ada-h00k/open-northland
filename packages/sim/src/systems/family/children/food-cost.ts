import { childFoodUnits, MAX_CHILD_FOOD_UNITS } from '../../../components/index.js';
import type { World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { childFoodExtraOf } from '../../readviews/index.js';

/** The food units a couple of `tribe` pays for a child: the match rule plus the nation's `childFoodExtra`,
 *  at most the rule's maximum, which is what one home's larder holds. Our rule. */
export function childFoodCost(world: World, ctx: SystemContext, tribe: number): number {
  return Math.min(MAX_CHILD_FOOD_UNITS, childFoodUnits(world) + childFoodExtraOf(ctx.content, tribe));
}
