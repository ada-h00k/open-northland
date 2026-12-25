import type { MarketDeal } from '../components/economy/market.js';
import { isPlainRecord } from '../core/plain-value.js';
import type { EntitySnapshot, WorldSnapshot } from './snapshot.js';
import { entitiesWith } from './snapshot-indexes.js';

/** A market house's orders and the trade value it holds. */
export interface MarketTradeView {
  readonly value: number;
  readonly deals: ReadonlyMap<number, MarketDeal>;
}

const NO_TRADE: MarketTradeView = { value: 0, deals: new Map() };
const NO_GLUTS: ReadonlyMap<number, number> = new Map();

/** Decode a house's `MarketTrade`; one without orders yet holds nothing and trades nothing. */
export function marketTradeView(house: EntitySnapshot): MarketTradeView {
  const raw = house.components.MarketTrade;
  if (!isPlainRecord(raw) || !Array.isArray(raw.deals)) return NO_TRADE;
  const deals = new Map<number, MarketDeal>();
  for (const entry of raw.deals) {
    if (!isPlainRecord(entry) || typeof entry.goodType !== 'number') continue;
    if (entry.deal === 'sell' || entry.deal === 'buy') deals.set(entry.goodType, entry.deal);
  }
  return { value: typeof raw.value === 'number' ? raw.value : 0, deals };
}

/** Decode how far `player`'s trade has moved each good's market, good type -> glut; a good at rest is
 *  absent. The snapshot carries the map as `[good, glut]` pairs. */
export function marketGlutsView(snapshot: WorldSnapshot, player: number): ReadonlyMap<number, number> {
  for (const entity of entitiesWith(snapshot, 'MarketGluts')) {
    const raw = entity.components.MarketGluts;
    if (!isPlainRecord(raw) || raw.player !== player || !Array.isArray(raw.gluts)) continue;
    const gluts = new Map<number, number>();
    for (const pair of raw.gluts) {
      if (!Array.isArray(pair)) continue;
      const [good, glut] = pair;
      if (typeof good === 'number' && typeof glut === 'number') gluts.set(good, glut);
    }
    return gluts;
  }
  return NO_GLUTS;
}
