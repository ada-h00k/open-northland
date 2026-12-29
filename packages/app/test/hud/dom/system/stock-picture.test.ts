import { TICKS_PER_SECOND } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { pickGoods } from '../../../../src/hud/dom/system/stock-picture.js';
import type { ShortGood } from '../../../../src/hud/summary/shortages.js';

const RAW = ['wood', 'stone', 'mud', 'iron', 'gold'];
const held = (amounts: Readonly<Record<string, number>>, ids: readonly string[] = RAW) =>
  ids.map((goodId) => ({ goodId, amount: amounts[goodId] ?? 0 }));
const short = (...goodIds: readonly string[]): ShortGood[] =>
  goodIds.map((goodId) => ({ goodId, shortage: { level: 'low', minutes: null } }));

const NOW = 1000;
const LONG_AFTER = NOW + 60 * TICKS_PER_SECOND;
const pictured = (...goodIds: readonly string[]) => goodIds.map((goodId) => ({ goodId, heldAt: NOW }));
const pick = (...args: Parameters<typeof pickGoods>): string[] =>
  pickGoods(...args).map(({ goodId }) => goodId);

describe('pickGoods', () => {
  it('shows the goods on hand, up to the three there is most of, and one for a group with none', () => {
    expect(pick([], held({ wood: 4, iron: 30, gold: 9, mud: 1 }), [], NOW)).toEqual(['iron', 'gold', 'wood']);
    expect(pick([], held({ stone: 2, gold: 9 }), [], NOW)).toEqual(['gold', 'stone']);
    expect(pick([], held({}), [], NOW)).toEqual(['wood']);
  });

  it('lets a short good in for the one there is least of, and moves none of the others', () => {
    const shown = pictured('iron', 'gold', 'wood');
    const goods = held({ wood: 4, iron: 30, gold: 9 });
    expect(pick(shown, goods, short('mud'), NOW)).toEqual(['iron', 'gold', 'mud']);
    expect(pick(shown, goods, short('gold'), NOW)).toEqual(['iron', 'gold', 'wood']);
    expect(pick(shown, goods, short('mud', 'stone', 'gold', 'wood'), NOW)).toEqual(['mud', 'gold', 'stone']);
  });

  it('changes a good only for one there is clearly more of', () => {
    const shown = pictured('wood', 'stone', 'mud');
    const even = { wood: 20, stone: 20, mud: 20 };
    expect(pick(shown, held({ ...even, iron: 22 }), [], NOW)).toEqual(['wood', 'stone', 'mud']);
    expect(pick(shown, held({ ...even, iron: 40 }), [], NOW)).toContain('iron');
  });

  it('keeps a good that just ran out in its place for a while, then lets it go', () => {
    const shown = pictured('wood', 'stone', 'mud');
    const goods = held({ wood: 20, mud: 5 });
    expect(pick(shown, goods, [], NOW + 1)).toEqual(['wood', 'stone', 'mud']);
    expect(pick(shown, goods, [], LONG_AFTER)).toEqual(['wood', 'mud']);
  });

  it('keeps a pinned good in sight however many others run short', () => {
    const goods = held({}, ['food_simple', 'wheat', 'flour', 'herb']);
    expect(pick([], goods, short('wheat', 'flour', 'herb'), NOW, 'food_simple')).toContain('food_simple');
  });
});
