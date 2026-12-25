import type { Market, MarketGood } from '@open-northland/data';
import { GLUT_PER_UNIT } from '../../components/index.js';

const PERCENT = 100;

/**
 * The market of one good behaves as a trader holding `depth` units at rest: its price is the good's value
 * times what is held at rest over what is held now. A unit sold to it adds one, a unit bought takes one, so
 * each deal moves the price against the player, and `depth` units sold past the balance halve it. Our rule.
 */
function heldAt(good: MarketGood, glut: number): number {
  return Math.max(GLUT_PER_UNIT, good.depth * GLUT_PER_UNIT + glut);
}

/** The price of `good` at `glut` over its value at rest, in whole percent. */
export function marketPricePct(good: MarketGood, glut: number): number {
  return Math.floor((PERCENT * good.depth * GLUT_PER_UNIT) / heldAt(good, glut));
}

/** The trade value a unit sold at `glut` brings, at least one point. */
export function marketSellPrice(good: MarketGood, glut: number): number {
  return Math.max(1, Math.floor((good.value * good.depth * GLUT_PER_UNIT) / heldAt(good, glut)));
}

/** The trade value a unit bought at `glut` costs, the merchants' cut included. */
export function marketBuyPrice(market: Market, good: MarketGood, glut: number): number {
  return Math.ceil(
    (good.value * market.buyPct * good.depth * GLUT_PER_UNIT) / (PERCENT * heldAt(good, glut)),
  );
}

/** Whether the merchants sell `good` at `glut`: not below the floor price. */
export function marketSells(market: Market, good: MarketGood, glut: number): boolean {
  return marketPricePct(good, glut) >= market.sellFloorPct;
}

/** Whether the merchants buy `good` at `glut`: not above the ceiling price. */
export function marketBuys(market: Market, good: MarketGood, glut: number): boolean {
  return marketPricePct(good, glut) <= market.buyCeilingPct;
}
