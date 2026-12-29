import type { StockCount } from '@open-northland/render';
import { describe, expect, it } from 'vitest';
import {
  counterColumns,
  counterShown,
  groupTotals,
  LISTED_GOODS,
  STOCK_LAYOUTS,
  tallyStock,
} from '../../../src/hud/summary/stock.js';

const GOODS = [
  'wood',
  'mead',
  'spice',
  'coin',
  'honey',
  'food_simple',
  'food_extra',
  'bread',
  'candy',
  'meat',
  'sheep',
  'chest',
];
const UNKNOWN_TYPE = 999;
const tallyOf = (held: Readonly<Record<string, number>>, extra: readonly StockCount[] = []) =>
  tallyStock(
    {
      stocks: [
        ...Object.entries(held).map(([id, amount]) => ({ goodType: GOODS.indexOf(id), amount })),
        ...extra,
      ],
    },
    (goodType) => GOODS[goodType],
  );

describe('tallyStock', () => {
  it('counts a dish still in its workshop as the edible it leaves as, and leaves the honey out', () => {
    const tally = tallyOf({ bread: 8, meat: 4, food_simple: 2, candy: 3, food_extra: 1, honey: 12 });
    const totals = groupTotals(tally);
    expect(totals.get('food')).toBe(18);
    expect([...totals.values()].reduce((sum, total) => sum + total, 0)).toBe(18);
  });

  it('reports a stocked good no group lists under "other", but no herd and no unknown type', () => {
    const tally = tallyOf({ sheep: 6, chest: 1, coin: 3 }, [{ goodType: UNKNOWN_TYPE, amount: 5 }]);
    expect(groupTotals(tally).get('other')).toBe(4);
    const [other] = STOCK_LAYOUTS[0]?.filter(({ id }) => id === 'other') ?? [];
    expect(other === undefined ? [] : counterColumns(other, tally, LISTED_GOODS).flat()).toContain('chest');
  });
});

describe('STOCK_LAYOUTS', () => {
  it('lists every good once in each layout, however many counters share it', () => {
    const sizes = STOCK_LAYOUTS.map((layout) => {
      const listed = layout.flatMap((counter) => counterColumns(counter, tallyOf({}), LISTED_GOODS).flat());
      expect(listed.sort()).toEqual([...LISTED_GOODS].sort());
      return layout.length;
    });
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(new Set(sizes).size).toBe(sizes.length);
  });
});

describe('counterShown', () => {
  it('shows the nation’s own drink always and another only while some is on hand', () => {
    const mead = { members: ['mead'] } as const;
    const spice = { members: ['spice'] } as const;
    const made = new Set(['mead', 'beer']);
    expect([mead, spice].map((counter) => counterShown(counter, tallyOf({}), made))).toEqual([true, false]);
    expect(counterShown(spice, tallyOf({ spice: 2 }), made)).toBe(true);
  });
});
