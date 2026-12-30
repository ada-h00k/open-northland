import type { Entity, World } from '../../../ecs/world.js';
import { ownedSettlers } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { actionHomeQualityFor, canSpendHomeQuality, spendHomeQuality } from '../home-quality.js';
import { consumeFoodUnits } from '../households.js';

/** The food a child costs a player with at least `people` people. */
export interface ChildFoodTier {
  readonly people: number;
  readonly food: number;
}

/** What a child costs as the settlement grows, smallest first. The owner's balance: the original takes 2
 *  food units whatever the settlement's size. */
export const CHILD_FOOD_TIERS: readonly ChildFoodTier[] = [
  { people: 0, food: 1 },
  { people: 50, food: 2 },
  { people: 200, food: 3 },
  { people: 500, food: 4 },
  { people: 1000, food: 5 },
];

/** The food units one use of the home's crockery takes off a child's cost, the owner's balance. The
 *  smallest settlement's child then costs no food at all. */
export const CROCKERY_CHILD_FOOD_SAVING = 1;

/** The food units a child costs `player` now, before the home's crockery: by the people the population
 *  limit counts too, children and soldiers included. An ownerless couple pays the lowest. */
export function childFoodCost(world: World, player: number | undefined): number {
  const people = player === undefined ? 0 : ownedSettlers(world, player).length;
  let food = 0;
  for (const tier of CHILD_FOOD_TIERS) {
    if (people < tier.people) break;
    food = tier.food;
  }
  return food;
}

/** The food units `home`'s larder must hold for a couple of `player` to start a child there. */
export function childFoodCostAt(
  world: World,
  ctx: SystemContext,
  player: number | undefined,
  home: Entity,
): number {
  const crockery = actionHomeQualityFor(ctx, 'cooking');
  const saved =
    crockery !== undefined && canSpendHomeQuality(world, home, 'cooking', crockery.useCost)
      ? CROCKERY_CHILD_FOOD_SAVING
      : 0;
  return childFoodCost(world, player) - saved;
}

/** Take {@link childFoodCostAt} from `home`'s larder, and the use of its crockery that lowered it. */
export function payChildFood(
  world: World,
  ctx: SystemContext,
  player: number | undefined,
  home: Entity,
): void {
  const crockery = actionHomeQualityFor(ctx, 'cooking');
  const saved =
    crockery !== undefined && spendHomeQuality(world, home, 'cooking', crockery.useCost)
      ? CROCKERY_CHILD_FOOD_SAVING
      : 0;
  consumeFoodUnits(world, ctx, home, childFoodCost(world, player) - saved);
}
