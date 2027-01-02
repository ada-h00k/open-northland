import { describe, expect, it } from 'vitest';
import { GLUT_PER_UNIT } from '../../../src/components/index.js';
import {
  marketBuyPrice,
  marketBuys,
  marketPricePct,
  marketSellPrice,
} from '../../../src/systems/market/index.js';
import { DEAR_TRADE, MARKET, WOOD_TRADE } from './support.js';

describe('market prices', () => {
  it('halve once the depth of the market has been sold to it, and double once half of it is bought', () => {
    const depth = WOOD_TRADE.depth * GLUT_PER_UNIT;
    expect(marketSellPrice(WOOD_TRADE, 0)).toBe(WOOD_TRADE.value);
    expect(marketSellPrice(WOOD_TRADE, depth)).toBe(WOOD_TRADE.value / 2);
    expect(marketPricePct(DEAR_TRADE, -depth / 2)).toBe(200);
    expect(marketBuyPrice(MARKET, DEAR_TRADE, 0)).toBe(150);
  });

  it('never earn on a good bought and sold straight back', () => {
    const dearest = -(DEAR_TRADE.depth * GLUT_PER_UNIT) / 2;
    expect(marketBuys(MARKET, DEAR_TRADE, dearest)).toBe(true);
    expect(marketBuys(MARKET, DEAR_TRADE, dearest - GLUT_PER_UNIT)).toBe(false);
    for (let glut = dearest; glut <= 30 * GLUT_PER_UNIT; glut += GLUT_PER_UNIT)
      expect(marketBuyPrice(MARKET, DEAR_TRADE, glut)).toBeGreaterThan(
        marketSellPrice(DEAR_TRADE, glut - GLUT_PER_UNIT),
      );
  });
});
