import { type DeepReadonly, defineComponent, type World } from '../../../ecs/world.js';
import { ensureLedgerCarrier, ledgerCarrier } from './ledger.js';

/**
 * Who ate a unit of food, or what it was spent on. A meal is eaten off a store, a heap, a ship's hold or
 * the eater's own load; `bags` is the food a soldier took into his equipment, its provisions included,
 * counted as the unit is used up or thrown away part-used; what a fallen man still held counts nowhere, as
 * the rest of his gear. The order is persisted ({@link foodUseKey}).
 */
export const FOOD_USES = [
  'men',
  'women',
  'fighters',
  'bags',
  'births',
  /** Spent on a recipe. */
  'crafting',
  'tribute',
] as const;

export type FoodUse = (typeof FOOD_USES)[number];

/** One number naming a use and the food it took. */
export function foodUseKey(use: FoodUse, goodType: number): number {
  return goodType * FOOD_USES.length + FOOD_USES.indexOf(use);
}

/** The use and the food a {@link foodUseKey} names. */
export function foodUseOf(key: number): { readonly use: FoodUse; readonly goodType: number } {
  return {
    use: FOOD_USES[key % FOOD_USES.length] as FoodUse,
    goodType: Math.floor(key / FOOD_USES.length),
  };
}

/**
 * One player's food beyond what the ledger's goods flows say, cumulative. What a bag used up is not here:
 * the ledger's `gearSpent` holds it.
 */
export interface PlayerFood {
  /** Dish -> units that came in as the food it becomes, never as the dish: a fisher lands plain food. */
  landedAs: Map<number, number>;
  /** Food -> units the homes' crockery added to deliveries. */
  cooked: Map<number, number>;
  /** {@link foodUseKey} -> units. */
  used: Map<number, number>;
}

/** Sim-only beside the ledger, on its carrier. */
const PlayerFoods = defineComponent<PlayerFood>('PlayerFood', 'players', { simOnly: true });

const NO_FOOD: DeepReadonly<PlayerFood> = { landedAs: new Map(), cooked: new Map(), used: new Map() };

/** `player`'s food; a player nothing was counted for, or an invalid slot, reads empty. */
export function playerFood(world: World, player: number): DeepReadonly<PlayerFood> {
  const carrier = ledgerCarrier(world, player);
  return (carrier === null ? undefined : world.tryGet(carrier, PlayerFoods)) ?? NO_FOOD;
}

function writeFood(
  world: World,
  player: number | undefined,
  counts: keyof PlayerFood,
  key: number,
  units: number,
): void {
  if (units <= 0) return;
  const carrier = ensureLedgerCarrier(world, player);
  if (carrier === null) return;
  if (!world.has(carrier, PlayerFoods)) {
    world.add(carrier, PlayerFoods, { landedAs: new Map(), cooked: new Map(), used: new Map() });
  }
  const held = world.mut(carrier, PlayerFoods)[counts];
  held.set(key, (held.get(key) ?? 0) + units);
}

/** Count `units` of `player`'s `dish` brought in already as the food it becomes. */
export function recordFoodLanded(
  world: World,
  player: number | undefined,
  dish: number,
  units: number,
): void {
  writeFood(world, player, 'landedAs', dish, units);
}

/** Count `units` of the food `goodType` the crockery of `player`'s home added, beside its
 *  `goodsProduced`. */
export function recordFoodCooked(
  world: World,
  player: number | undefined,
  goodType: number,
  units: number,
): void {
  writeFood(world, player, 'cooked', goodType, units);
}

/** Count `units` of `player`'s food `goodType` gone to `use`, beside its `goodsConsumed`. */
export function recordFoodUse(
  world: World,
  player: number | undefined,
  use: Exclude<FoodUse, 'bags'>,
  goodType: number,
  units: number,
): void {
  writeFood(world, player, 'used', foodUseKey(use, goodType), units);
}
