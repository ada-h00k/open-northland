import {
  type MarketDeal,
  type SpoilsSlot,
  spoilsOfLastMinute,
  type TradeSum,
} from '../components/economy/market.js';
import { isPlainRecord } from '../core/plain-value.js';
import type { EntitySnapshot, WorldSnapshot } from './snapshot.js';
import { entitiesWith } from './snapshot-indexes.js';

/** A market house's orders and the trade value it holds. */
export interface MarketTradeView {
  readonly value: number;
  readonly deals: ReadonlyMap<number, MarketDeal>;
}

const NO_TRADE: MarketTradeView = { value: 0, deals: new Map() };
const NO_GLUTS: MarketGlutsView = { goods: new Map(), spoils: 0 };

/** Decode a house's `MarketTrade`; one without orders yet holds nothing and trades nothing. */
export function marketTradeView(house: EntitySnapshot): MarketTradeView {
  const raw = house.components.MarketTrade;
  if (!isPlainRecord(raw) || !Array.isArray(raw.deals)) return NO_TRADE;
  const deals = new Map<number, MarketDeal>();
  for (const entry of raw.deals) {
    if (!isPlainRecord(entry) || typeof entry.goodType !== 'number') continue;
    if (entry.deal === 'sell' || entry.deal === 'buy') deals.set(entry.goodType, entry.deal);
  }
  return {
    value: typeof raw.value === 'number' ? raw.value : 0,
    deals,
  };
}

/** How far one player has moved his market: good type -> glut, a good at rest absent, and the glut of his
 *  spoils of war. */
export interface MarketGlutsView {
  readonly goods: ReadonlyMap<number, number>;
  readonly spoils: number;
}

/** Decode `player`'s gluts. The snapshot carries the map as `[good, glut]` pairs. */
export function marketGlutsView(snapshot: WorldSnapshot, player: number): MarketGlutsView {
  for (const entity of entitiesWith(snapshot, 'MarketGluts')) {
    const raw = entity.components.MarketGluts;
    if (!isPlainRecord(raw) || raw.player !== player || !Array.isArray(raw.gluts)) continue;
    const goods = new Map<number, number>();
    for (const pair of raw.gluts) {
      if (!Array.isArray(pair)) continue;
      const [good, glut] = pair;
      if (typeof good === 'number' && typeof glut === 'number') goods.set(good, glut);
    }
    return { goods, spoils: typeof raw.spoils === 'number' ? raw.spoils : 0 };
  }
  return NO_GLUTS;
}

/** The trade value war brought a player's markets, over the whole game and in the minute before the snapshot. */
export interface WarSpoilsView {
  readonly total: number;
  readonly lastMinute: number;
}

const isSpoilsSlot = (raw: unknown): raw is SpoilsSlot =>
  isPlainRecord(raw) && typeof raw.from === 'number' && typeof raw.value === 'number';

/** `player`'s {@link WarSpoilsView}, nothing for one who took no spoils yet. */
export function warSpoilsView(snapshot: WorldSnapshot, player: number | undefined): WarSpoilsView {
  for (const e of entitiesWith(snapshot, 'WarSpoils')) {
    const raw = e.components.WarSpoils;
    if (!isPlainRecord(raw) || raw.player !== player) continue;
    return {
      total: typeof raw.total === 'number' ? raw.total : 0,
      lastMinute: Array.isArray(raw.recent)
        ? spoilsOfLastMinute(raw.recent.filter(isSpoilsSlot), snapshot.tick)
        : 0,
    };
  }
  return { total: 0, lastMinute: 0 };
}

/** What a player's markets sold and bought over the whole game: good type -> sum, a good never traded absent. */
export type MarketTurnoverView = Readonly<Record<MarketDeal, ReadonlyMap<number, TradeSum>>>;

const isTradeSum = (raw: unknown): raw is TradeSum =>
  isPlainRecord(raw) && typeof raw.units === 'number' && typeof raw.value === 'number';

/** One side of a turnover. The snapshot carries the map as `[good, sum]` pairs. */
function tradeSums(raw: unknown): ReadonlyMap<number, TradeSum> {
  const sums = new Map<number, TradeSum>();
  if (!Array.isArray(raw)) return sums;
  for (const pair of raw) {
    if (!Array.isArray(pair)) continue;
    const [good, sum] = pair;
    if (typeof good === 'number' && isTradeSum(sum)) sums.set(good, sum);
  }
  return sums;
}

/** `player`'s {@link MarketTurnoverView}, empty for one whose markets struck no deal yet. */
export function marketTurnoverView(snapshot: WorldSnapshot, player: number): MarketTurnoverView {
  for (const e of entitiesWith(snapshot, 'MarketTurnover')) {
    const raw = e.components.MarketTurnover;
    if (isPlainRecord(raw) && raw.player === player)
      return { sell: tradeSums(raw.sell), buy: tradeSums(raw.buy) };
  }
  return { sell: new Map(), buy: new Map() };
}
