import type { ContentSet } from '@open-northland/data';
import {
  Female,
  type FoodUse,
  foodUseKey,
  type PlayerFood,
  type PlayerLedgerView,
  recordFoodUse,
} from '../../components/index.js';
import type { DeepReadonly, Entity, World } from '../../ecs/world.js';
import { foldFormedGoods } from '../equipment/forming.js';
import { cookingWareOf, edibleGoodFormOf, isEdibleFoodIn, isFighter } from '../readviews/index.js';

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
 * Good -> units of food `ledger` counted produced, by what they were made as: a dish such as bread, meat or a
 * catch, or the crockery that added them to a home's delivery. Food made as none stands under itself.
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
  const crockery = cookingWareOf(content);
  if (crockery !== undefined) {
    for (const [good, units] of food.cooked) {
      add(made, crockery, units);
      add(made, good, -units);
    }
  }
  return made;
}

/**
 * {@link foodUseKey} -> units of food gone to each use, summing to the food `ledger` counted consumed.
 * Provisions count as the one unit of food formed into them.
 */
export function foodUsed(
  content: ContentSet,
  ledger: PlayerLedgerView,
  food: DeepReadonly<PlayerFood>,
): Map<number, number> {
  const used = new Map(food.used);
  for (const [good, units] of foldFormedGoods(content, ledger.gearSpent)) {
    if (isEdibleFoodIn(content, good)) add(used, foodUseKey('bags', edibleGoodFormOf(content, good)), units);
  }
  return used;
}
