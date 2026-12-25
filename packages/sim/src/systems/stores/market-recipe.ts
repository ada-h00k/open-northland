import type { Market, MarketGood, Recipe } from '@open-northland/data';
import { Building, type MarketDealEntry, marketDealsOf } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext } from '../context.js';

/** One unit a deal: what a merchant sells or buys at a time. */
const DEAL_UNITS = 1;

/** The trade `house` runs, or undefined for a house with no market. */
export function marketOf(world: World, ctx: ContentContext, house: Entity): Market | undefined {
  const type = world.tryGet(house, Building)?.buildingType;
  return type === undefined ? undefined : contentIndex(ctx.content).buildings.get(type)?.market;
}

/** The goods of `market` that `deals` set to `deal`, in the market's own order. */
export function dealtGoods(
  market: Market,
  deals: readonly MarketDealEntry[],
  deal: MarketDealEntry['deal'],
): MarketGood[] {
  return market.goods.filter((good) =>
    deals.some((entry) => entry.deal === deal && entry.goodType === good.goodType),
  );
}

interface HeldRecipe {
  readonly market: Market;
  readonly recipe: Recipe;
}

/** The recipe of each set of orders; the orders are replaced as a whole, so the list is the key. */
const recipes = new WeakMap<readonly MarketDealEntry[], HeldRecipe>();

/**
 * A market's orders as the recipe its carrier and its shelves are run by: a good to sell is an input, kept
 * for the merchants and restocked, and every other good it trades an output, so what it buys and what
 * is left of a good taken off sale is carried out to the stores. No cycle of it ever runs. Undefined for a
 * house with no market.
 */
export function marketRecipeOf(world: World, ctx: ContentContext, house: Entity): Recipe | undefined {
  const market = marketOf(world, ctx, house);
  if (market === undefined) return undefined;
  const deals = marketDealsOf(world, house);
  const held = recipes.get(deals);
  if (held?.market === market) return held.recipe;
  const sold = new Set(dealtGoods(market, deals, 'sell').map((good) => good.goodType));
  const line = ({ goodType }: MarketGood) => ({ goodType, amount: DEAL_UNITS });
  const recipe: Recipe = {
    inputs: market.goods.filter((good) => sold.has(good.goodType)).map(line),
    outputs: market.goods.filter((good) => !sold.has(good.goodType)).map(line),
    ticks: 1,
  };
  recipes.set(deals, { market, recipe });
  return recipe;
}
