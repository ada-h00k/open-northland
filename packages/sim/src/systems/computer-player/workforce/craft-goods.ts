import type { BuildingType, ContentSet, Recipe } from '@open-northland/data';
import {
  PRODUCTION_UNLIMITED,
  type ProductionCountersView,
  productionCountOf,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { World } from '../../../ecs/world.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import type { SystemContext } from '../../context.js';
import { goodEnabled } from '../../progression/index.js';
import { recipeTablesOf } from '../../stores/index.js';
import type { SeatSupply } from './supply.js';

/**
 * Whether every input of `good`'s `recipe` with supply lines lies at or above its comfort line, or while the
 * worker already makes the good (`selected`) above its short line: a surplus product never eats the wood
 * or stone the sites and homes still want. True for an input without supply lines.
 */
export function inputsSpare(
  { supply, recipe }: { readonly supply: SeatSupply; readonly recipe: (good: number) => Recipe | undefined },
  good: number,
  selected: boolean,
): boolean {
  return recipe(good)?.inputs.every((input) => !supply.isShort(input.goodType, !selected)) ?? true;
}

/** The goods named by content `ids` that the type makes (`products`), each once, ascending. */
export function goodsOf(ctx: SystemContext, products: readonly number[], ids: readonly string[]): number[] {
  const goods: number[] = [];
  for (const id of ids) {
    const good = goodTypeByContentId(ctx.content, id)?.typeId;
    if (good !== undefined && products.includes(good) && !goods.includes(good)) goods.push(good);
  }
  return goods.sort((a, b) => a - b);
}

/** The {@link productsOf} `player` may make: the goods its `tribe` may have and, under the experience gates,
 *  has discovered ({@link goodEnabled}), so a smith is never held to a weapon his seat has still to earn. */
export function enabledProducts(
  world: World,
  ctx: SystemContext,
  player: number,
  tribe: number | undefined,
  type: BuildingType,
): readonly number[] {
  const products = productsOf(ctx, type);
  if (tribe === undefined) return products;
  return products.filter((good) => goodEnabled(world, ctx, player, tribe, good));
}

/** The goods a workplace type's recipes make, ascending: the products a selection counter can name. */
export function recipeProductsOf(ctx: SystemContext, type: BuildingType): readonly number[] {
  let byType = recipeProductsByContent.get(ctx.content);
  if (byType === undefined) {
    byType = new Map();
    recipeProductsByContent.set(ctx.content, byType);
  }
  let products = byType.get(type.typeId);
  if (products === undefined) {
    const recipes = contentIndex(ctx.content).recipeByProductByBuilding.get(type.typeId);
    products = [...(recipes?.keys() ?? [])].sort((a, b) => a - b);
    byType.set(type.typeId, products);
  }
  return products;
}

/** {@link recipeProductsOf} per content and building type id: content-static, shared, never edited. */
const recipeProductsByContent = new WeakMap<ContentSet, Map<number, readonly number[]>>();

/** The goods a workplace type makes, ascending: its recipes' outputs and the field-farmed goods it
 *  produces without a recipe, as the farm's grain. */
export function productsOf(ctx: SystemContext, type: BuildingType): readonly number[] {
  let byType = productsByContent.get(ctx.content);
  if (byType === undefined) {
    byType = new Map();
    productsByContent.set(ctx.content, byType);
  }
  let products = byType.get(type.typeId);
  if (products === undefined) {
    const crafted = contentIndex(ctx.content).mergedRecipeByBuilding.get(type.typeId)?.outputs ?? [];
    products = [...new Set([...crafted.map((o) => o.goodType), ...type.produces])].sort((a, b) => a - b);
    byType.set(type.typeId, products);
  }
  return products;
}

/** {@link productsOf} per content and building type id: content-static, shared, never edited. */
const productsByContent = new WeakMap<ContentSet, Map<number, readonly number[]>>();

/** The stock a recipe's inputs are counted in. */
export interface InputStock {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly supply: SeatSupply;
  /** The units of each good held back for the ships the seat still lacks (`fleetReserve`). */
  readonly reserve: ReadonlyMap<number, number>;
  /** The seat's nation, whose own recipe of a good goes before the common one. */
  readonly tribe: number | undefined;
}

/** The recipe of `good` at a `type` house of the seat's nation, at the match's production cost. */
export function recipeAt(
  { world, ctx, tribe }: Pick<InputStock, 'world' | 'ctx' | 'tribe'>,
  type: BuildingType,
  good: number,
): Recipe | undefined {
  const tables = recipeTablesOf(world, ctx.content);
  const own =
    tribe === undefined
      ? undefined
      : tables.nationRecipeByProductByBuilding.get(type.typeId)?.get(tribe)?.get(good);
  return own ?? tables.recipeByProductByBuilding.get(type.typeId)?.get(good);
}

/**
 * Whether the seat's stock (stores, shelves, hands, heaps in reach) holds the whole inputs of one cycle of
 * `good` at `type`: each input's recipe amount, or while the worker already has the good `selected`, a
 * unit of each, so a cycle half fed keeps its man through the band. True for a good without a recipe or
 * inputs, as a vehicle built on its yard.
 */
export function inputsInStock(
  stock: InputStock,
  type: BuildingType,
  good: number,
  selected: boolean,
): boolean {
  const { supply, reserve } = stock;
  const recipe = recipeAt(stock, type, good);
  if (recipe === undefined) return true;
  return recipe.inputs.every(
    (input) =>
      supply.wholeUnits(input.goodType) - (reserve.get(input.goodType) ?? 0) >= (selected ? 1 : input.amount),
  );
}

/** Whether a cycle of `good` at `type` would take an input below what the {@link InputStock.reserve} holds back. */
export function heldBack(stock: InputStock, type: BuildingType, good: number): boolean {
  const { supply, reserve } = stock;
  return (
    recipeAt(stock, type, good)?.inputs.some((input) => {
      const held = reserve.get(input.goodType) ?? 0;
      return held > 0 && supply.wholeUnits(input.goodType) - held < input.amount;
    }) === true
  );
}

/** Content-keyed: the goods a workplace's recipe makes. */
const craftedByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

export function craftedGoods(content: ContentSet): ReadonlySet<number> {
  let crafted = craftedByContent.get(content);
  if (crafted === undefined) {
    const tables = [...contentIndex(content).recipeByProductByBuilding.values()];
    crafted = new Set(tables.flatMap((byProduct) => [...byProduct.keys()]));
    craftedByContent.set(content, crafted);
  }
  return crafted;
}

/** Whether two ascending good lists are the same. */
export function sameGoods(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((g, i) => g === b[i]);
}

/**
 * The list `setProductionGoods` leaves on `selection`: its unlimited products when every other one of
 * `recipeProducts` (ascending) is stopped. Empty for no selection or for a finite counter the player set,
 * so the tuner reissues its list.
 */
export function selectedGoods(
  selection: ProductionCountersView | undefined,
  recipeProducts: readonly number[],
): readonly number[] {
  if (selection === undefined) return [];
  const goods: number[] = [];
  for (const good of recipeProducts) {
    const count = productionCountOf(selection, good);
    if (count === PRODUCTION_UNLIMITED) goods.push(good);
    else if (count !== 0) return [];
  }
  return goods;
}

/** Whether `selection` stops every one of `recipeProducts`: a worker the tuner rested. */
export function resting(
  selection: ProductionCountersView | undefined,
  recipeProducts: readonly number[],
): boolean {
  return selection !== undefined && recipeProducts.every((good) => productionCountOf(selection, good) === 0);
}
