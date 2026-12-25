import type { Market, MarketGood } from '@open-northland/data';
import {
  Building,
  Chat,
  CurrentAtomic,
  GLUT_PER_UNIT,
  JobAssignment,
  MarketTrade,
  marketDealsOf,
  marketGlutOf,
  ownerOf,
  recordBuildingOutput,
  recordGoods,
  Stockpile,
  setStockAmount,
  writeMarketGlut,
} from '../../components/index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { grantTradeExperience } from '../progression/index.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { dealtGoods, marketOf, stockCapacity } from '../stores/index.js';
import { marketBuyPrice, marketBuys, marketPricePct, marketSellPrice, marketSells } from './prices.js';

/** Units a merchant sells, and buys, in one deal. */
const DEAL_UNITS = 1;

/** A good a merchant would trade now, at what price, and the glut it stands at. */
interface Offer {
  readonly good: MarketGood;
  readonly glut: number;
  readonly pct: number;
  readonly price: number;
  readonly stocked: number;
}

function stockedAt(world: World, house: Entity, goodType: number): number {
  return world.tryGet(house, Stockpile)?.amounts.get(goodType) ?? 0;
}

const tradeValueOf = (world: World, house: Entity): number => world.tryGet(house, MarketTrade)?.value ?? 0;

/**
 * The unit the house sells next: of the goods set to sell that lie on its shelf at a price not below the
 * floor, the one selling best against its value, so several goods on offer go out by turns. The fuller
 * shelf, then the market's own order, breaks a tie. None while the sale would run the trade value past
 * what the house may hold.
 */
function nextSale(world: World, house: Entity, market: Market): Offer | null {
  const player = ownerOf(world, house);
  const value = tradeValueOf(world, house);
  let best: Offer | null = null;
  for (const good of dealtGoods(market, marketDealsOf(world, house), 'sell')) {
    const stocked = stockedAt(world, house, good.goodType);
    const glut = marketGlutOf(world, player, good.goodType);
    const price = marketSellPrice(good, glut);
    if (stocked < DEAL_UNITS || !marketSells(market, good, glut) || value + price > market.purse) continue;
    const pct = marketPricePct(good, glut);
    if (best === null || pct > best.pct || (pct === best.pct && stocked > best.stocked))
      best = { good, glut, pct, price, stocked };
  }
  return best;
}

/**
 * The unit the house buys next: of the goods set to buy that have room on the shelf and a price not above
 * the ceiling, the one cheapest against its value, the emptier shelf on a tie. It is the one the house saves
 * for: with too little trade value nothing cheaper is bought in its place, or a dear good would never come.
 */
function nextPurchase(world: World, ctx: ContentContext, house: Entity, market: Market): Offer | null {
  const player = ownerOf(world, house);
  let best: Offer | null = null;
  for (const good of dealtGoods(market, marketDealsOf(world, house), 'buy')) {
    const stocked = stockedAt(world, house, good.goodType);
    const glut = marketGlutOf(world, player, good.goodType);
    if (stocked + DEAL_UNITS > stockCapacity(world, ctx, house, good.goodType)) continue;
    if (!marketBuys(market, good, glut)) continue;
    const pct = marketPricePct(good, glut);
    if (best === null || pct < best.pct || (pct === best.pct && stocked < best.stocked))
      best = { good, glut, pct, price: marketBuyPrice(market, good, glut), stocked };
  }
  return best;
}

/** The goods set to buy whose shelf in `house` is full, so no more of them is bought until one leaves. */
export function fullPurchaseShelves(world: World, ctx: ContentContext, house: Entity): readonly number[] {
  const market = marketOf(world, ctx, house);
  if (market === undefined) return [];
  return dealtGoods(market, marketDealsOf(world, house), 'buy')
    .map((good) => good.goodType)
    .filter((good) => stockedAt(world, house, good) + DEAL_UNITS > stockCapacity(world, ctx, house, good));
}

/** Whether a good on sale lies on the shelf at a fair price and only the trade value `house` may still
 *  hold keeps it there. */
export function marketPurseFull(world: World, ctx: ContentContext, house: Entity): boolean {
  const market = marketOf(world, ctx, house);
  if (market === undefined) return false;
  const player = ownerOf(world, house);
  const room = market.purse - tradeValueOf(world, house);
  return dealtGoods(market, marketDealsOf(world, house), 'sell').some((good) => {
    const glut = marketGlutOf(world, player, good.goodType);
    return (
      stockedAt(world, house, good.goodType) >= DEAL_UNITS &&
      marketSells(market, good, glut) &&
      marketSellPrice(good, glut) > room
    );
  });
}

/** Whether the orders of `house` can come to no deal as things stand, whatever its carriers bring: nothing is set
 *  to sell that its trade value has room for, and it pays for nothing set to buy. */
export function marketAtRest(world: World, ctx: ContentContext, house: Entity): boolean {
  const market = marketOf(world, ctx, house);
  if (market === undefined) return false;
  const player = ownerOf(world, house);
  const value = tradeValueOf(world, house);
  const deals = marketDealsOf(world, house);
  const glut = (good: MarketGood): number => marketGlutOf(world, player, good.goodType);
  return (
    dealtGoods(market, deals, 'sell').every(
      (good) => value + marketSellPrice(good, glut(good)) > market.purse,
    ) && dealtGoods(market, deals, 'buy').every((good) => marketBuyPrice(market, good, glut(good)) > value)
  );
}

/** Whether `merchant` is talking a deal over: with a customer, or alone by the stalls. */
function inDeal(world: World, merchant: Entity): boolean {
  const chat = world.tryGet(merchant, Chat);
  return (
    (chat?.kind === 'deal' && chat.seeker) ||
    world.tryGet(merchant, CurrentAtomic)?.effect.kind === 'marketDeal'
  );
}

/**
 * Whether one more merchant of `house` has a deal to talk over beside his colleagues' running ones: a unit
 * on the shelves to sell, or trade value for a purchase. An estimate that spares idle talk, not a
 * reservation: each deal takes what it finds at its end.
 */
export function marketHasDeal(world: World, ctx: ContentContext, house: Entity): boolean {
  const market = marketOf(world, ctx, house);
  if (market === undefined || world.get(house, Building).built < ONE) return false;
  let open = 0;
  const sale = nextSale(world, house, market);
  if (sale !== null) open += sale.stocked;
  const purchase = nextPurchase(world, ctx, house, market);
  if (purchase !== null) open += Math.floor(tradeValueOf(world, house) / purchase.price);
  if (open === 0) return false;
  for (const worker of assignedWorkers(world, house)) if (inDeal(world, worker)) open--;
  return open > 0;
}

/**
 * Strike `merchant`'s deal at the end of his talk: his house sells one unit, then buys one with the trade
 * value it holds. Either half is left out when nothing is on offer for it, and a deal of neither teaches
 * nothing.
 */
export function strikeMarketDeal(world: World, ctx: SystemContext, merchant: Entity): void {
  const house = world.tryGet(merchant, JobAssignment)?.workplace;
  const market = house === undefined ? undefined : marketOf(world, ctx, house);
  if (house === undefined || market === undefined || !world.has(house, MarketTrade)) return;
  const player = ownerOf(world, house);
  if (player === undefined) return;

  const sale = nextSale(world, house, market);
  if (sale !== null) {
    const { goodType } = sale.good;
    setStockAmount(world, house, goodType, sale.stocked - DEAL_UNITS);
    writeMarketGlut(world, player, goodType, sale.glut + DEAL_UNITS * GLUT_PER_UNIT);
    world.mut(house, MarketTrade).value += sale.price;
    recordGoods(world, player, 'goodsTradedOut', goodType, DEAL_UNITS);
  }
  const purchase = nextPurchase(world, ctx, house, market);
  const bought = purchase !== null && purchase.price <= tradeValueOf(world, house);
  if (bought) {
    const { goodType } = purchase.good;
    setStockAmount(world, house, goodType, purchase.stocked + DEAL_UNITS);
    writeMarketGlut(world, player, goodType, purchase.glut - DEAL_UNITS * GLUT_PER_UNIT);
    world.mut(house, MarketTrade).value -= purchase.price;
    recordGoods(world, player, 'goodsTradedIn', goodType, DEAL_UNITS);
    recordBuildingOutput(world, house, ctx.tick, goodType, DEAL_UNITS);
  }
  if (sale !== null || bought) grantTradeExperience(world, ctx, merchant);
}
