import { describe, expect, it } from 'vitest';
import { pickGoods } from '../../../../src/hud/dom/system/stock-picture.js';
import type { ShortGood } from '../../../../src/hud/summary/shortages.js';

const RAW = ['wood', 'stone', 'mud', 'iron', 'gold'];
const held = (amounts: Readonly<Record<string, number>>, ids: readonly string[] = RAW) =>
  ids.map((goodId) => ({ goodId, amount: amounts[goodId] ?? 0 }));
const short = (...goodIds: readonly string[]): ShortGood[] =>
  goodIds.map((goodId) => ({ goodId, shortage: { level: 'low', minutes: null } }));

describe('pickGoods', () => {
  it('shows the three goods there is most of, and the first listed while there are none', () => {
    expect(pickGoods([], held({}), [])).toEqual(['wood', 'stone', 'mud']);
    expect(pickGoods([], held({ wood: 4, iron: 30, gold: 9, mud: 1 }), [])).toEqual(['iron', 'gold', 'wood']);
  });

  it('lets a short good in for the one there is least of, and moves none of the others', () => {
    const shown = ['iron', 'gold', 'wood'];
    const amounts = held({ wood: 4, iron: 30, gold: 9 });
    expect(pickGoods(shown, amounts, short('mud'))).toEqual(['iron', 'gold', 'mud']);
    expect(pickGoods(shown, amounts, short('gold'))).toEqual(shown);
    expect(pickGoods(shown, amounts, short('mud', 'stone', 'gold', 'wood'))).toEqual([
      'mud',
      'gold',
      'stone',
    ]);
  });

  it('changes a good only for one there is clearly more of, not for a stock that ran out alone', () => {
    const shown = ['wood', 'stone', 'mud'];
    expect(pickGoods(shown, held({ wood: 20, stone: 20, mud: 20, iron: 22 }), [])).toEqual(shown);
    expect(pickGoods(shown, held({ wood: 20, stone: 20, mud: 20, iron: 40 }), [])).toContain('iron');
    expect(pickGoods(shown, held({ wood: 20, stone: 20 }), [])).toEqual(shown);
  });

  it('keeps a pinned good in sight however many others run short', () => {
    const goods = held({}, ['food_simple', 'wheat', 'flour', 'herb']);
    expect(pickGoods([], goods, short('wheat', 'flour', 'herb'), 'food_simple')).toContain('food_simple');
  });
});
