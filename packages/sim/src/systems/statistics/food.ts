import type { ContentSet } from '@open-northland/data';
import {
  Female,
  type FoodUse,
  foodUseKey,
  type PlayerFood,
  type PlayerLedgerView,
  recordFoodUse,
} from '../../components/index.js';
import { ZERO } from '../../core/fixed.js';
import type { DeepReadonly, Entity, World } from '../../ecs/world.js';
import { goodsSetDownFrom } from '../equipment/index.js';
import { edibleGoodFormOf, isEdibleFoodIn, isFighter } from '../readviews/index.js';

/** Count `units` of `goodType` gone to `use` when it is food, under the food a dish becomes. */
export function countFoodUse(
  world: World,
  content: ContentSet,
  player: number | undefined,
  use: Exclude<FoodUse, 'bags'>,
  goodType: number,
  units: number,
): void {
  if (!isEdibleFoodIn(content, goodType)) return;
  recordFoodUse(world, player, use, edibleGoodFormOf(content, goodType), units);
}

/** The use a meal of `eater` counts as. Children eat nothing, so every other eater is a grown one. */
export function eaterUse(world: World, content: ContentSet, eater: Entity): 'men' | 'women' | 'fighters' {
  if (isFighter(world, content, eater)) return 'fighters';
  return world.has(eater, Female) ? 'women' : 'men';
}

function add(counts: Map<number, number>, key: number, units: number): void {
  counts.set(key, (counts.get(key) ?? 0) + units);
}

/**
 * Dish -> units of food `ledger` counted produced, by what they were made as: bread, meat, a catch. Food
 * made as no dish, such as what a home's crockery adds, stands under the food itself.
 */
export function foodMadeByDish(
  content: ContentSet,
  ledger: PlayerLedgerView,
  food: DeepReadonly<PlayerFood>,
): Map<number, number> {
  const made = new Map<number, number>();
  for (const [good, units] of ledger.goodsProduced) if (isEdibleFoodIn(content, good)) made.set(good, units);
  for (const [dish, units] of food.landedAs) {
    add(made, dish, units);
    add(made, edibleGoodFormOf(content, dish), -units);
  }
  return made;
}

/**
 * {@link foodUseKey} -> units of food gone to each use, summing to the food and the provisions `ledger`
 * counted consumed. Provisions count as the one unit of food formed into them.
 */
export function foodUsed(
  content: ContentSet,
  ledger: PlayerLedgerView,
  food: DeepReadonly<PlayerFood>,
): Map<number, number> {
  const used = new Map(food.used);
  for (const [good, units] of ledger.gearSpent) {
    const [held] = goodsSetDownFrom(content, { goodType: good, degreeOfUse: ZERO });
    if (held === undefined || !isEdibleFoodIn(content, held)) continue;
    add(used, foodUseKey('bags', edibleGoodFormOf(content, held)), units);
  }
  return used;
}
