import { type Market, type MarketGood, type MarketSpoils, SPOILS_HITPOINTS } from '@open-northland/data';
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

/** The trade value a market may hold for an owner of `people`: a larger settlement saves up more. */
export function marketPurse(market: Market, people: number): number {
  return market.purse + market.pursePerPerson * people;
}

/** What a war pays for: a fighter or a grown settler killed, a standing house razed, by its full `hitpoints`. */
export type Fallen = 'soldier' | 'civilian' | { readonly hitpoints: number };

/** The trade value of `fallen` at the full rate. Our rule: a house is worth the work of bringing it down. */
export function spoilsWorth(spoils: MarketSpoils, fallen: Fallen): number {
  if (typeof fallen === 'string') return spoils[fallen];
  return Math.round((spoils.building * fallen.hitpoints) / SPOILS_HITPOINTS);
}

/** The rate the next spoils are paid at, in whole percent of the full one, at a spoils `glut`. Our rule, the
 *  prices' own curve: a massacre pays little more than a raid, and a raid now and then pays best. */
export function spoilsPct(spoils: MarketSpoils, glut: number): number {
  const depth = spoils.depth * GLUT_PER_UNIT;
  return Math.round((PERCENT * depth) / (depth + glut));
}

/** The trade value `fallen` brings at a spoils `glut`. */
export function spoilsValue(spoils: MarketSpoils, fallen: Fallen, glut: number): number {
  const depth = spoils.depth * GLUT_PER_UNIT;
  return Math.round((spoilsWorth(spoils, fallen) * depth) / (depth + glut));
}
