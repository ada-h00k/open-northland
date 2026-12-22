import { GoodType, WeaponType } from '@open-northland/data';
import { type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { goodsGroups } from '../../../../../src/hud/statistics/tabs/economy/groups.js';
import {
  edibleStock,
  foodTotal,
  type GoodRow,
  RECENT_MINUTES,
} from '../../../../../src/hud/statistics/tabs/economy/rows.js';
import { historyOf } from '../../../../support/statistics.js';

const sandbox = sandboxContent();
const WOOD = 1;
const STONE = 2;
const IRON = 3;
const WHEAT = 4;
const FLOUR = 5;
const FOOD = 6;
const BREAD = 7;
const BOW = 8;
const SWORD = 9;
const AMULET = 10;
const COIN = 11;
const TOOL = 12;
const POT = 13;
const BOW_REACH = 15;
const SWORD_REACH = 1;
const ARROWS = 1;

const input = (goodType: number) => ({ goodType, amount: 1 });
const onMap = { producedOnMap: true, producedInHouse: false, inputGood: true };
const goods = [
  GoodType.parse({ typeId: WOOD, id: 'wood', classification: onMap }),
  GoodType.parse({ typeId: STONE, id: 'stone', classification: onMap }),
  GoodType.parse({ typeId: IRON, id: 'iron', classification: onMap }),
  GoodType.parse({ typeId: WHEAT, id: 'wheat', classification: onMap }),
  GoodType.parse({ typeId: FLOUR, id: 'flour', productionInputs: [input(WHEAT)] }),
  GoodType.parse({ typeId: FOOD, id: 'food_simple' }),
  GoodType.parse({ typeId: BREAD, id: 'bread', productionInputs: [input(FLOUR)] }),
  GoodType.parse({ typeId: BOW, id: 'bow', equip: { category: 'weapon' } }),
  GoodType.parse({
    typeId: SWORD,
    id: 'sword',
    productionInputs: [input(WOOD), input(IRON)],
    equip: { category: 'weapon' },
  }),
  GoodType.parse({
    typeId: AMULET,
    id: 'amulet',
    productionInputs: [input(IRON)],
    equip: { category: 'misc' },
  }),
  GoodType.parse({ typeId: COIN, id: 'coin', productionInputs: [input(IRON)] }),
  GoodType.parse({
    typeId: TOOL,
    id: 'tool',
    productionInputs: [input(WOOD)],
    equip: { category: 'tool', wears: true, uses: 1 },
  }),
  GoodType.parse({
    typeId: POT,
    id: 'pot',
    productionInputs: [input(STONE)],
    homeQuality: {
      effect: 'cooking',
      deliveryValue: 1,
      minimumHomeLevel: 0,
      capacity: 1,
      fetchBelow: 0,
      useCost: 1,
    },
  }),
];
// Wood builds three houses against the two recipes that use it, stone two against one; iron one against
// the three recipes that use it.
const [first, second, third] = sandbox.buildings;
if (first === undefined || second === undefined || third === undefined) {
  throw new Error('the sandbox has too few buildings');
}
const content = {
  ...sandbox,
  goods,
  weapons: [
    WeaponType.parse({ typeId: 1, id: 'bow', goodType: BOW, munitionType: ARROWS, maxRange: BOW_REACH }),
    WeaponType.parse({ typeId: 2, id: 'sword', goodType: SWORD, maxRange: SWORD_REACH }),
  ],
  buildings: [
    { ...first, construction: [input(WOOD), input(STONE), input(IRON)] },
    { ...second, construction: [input(WOOD), input(STONE)] },
    { ...third, construction: [input(WOOD)] },
  ],
};

describe('goods groups', () => {
  const groups = goodsGroups(content);

  it('groups the goods off the content: what is eaten and made into food, building, raw, arms, the rest', () => {
    const by = (group: string): number[] =>
      goods.filter((good) => groups.groupOf(good.typeId) === group).map((good) => good.typeId);
    expect(by('food')).toEqual([WHEAT, FLOUR, FOOD, BREAD]);
    expect(by('building')).toEqual([WOOD, STONE]);
    expect(by('resources')).toEqual([IRON]);
    expect(by('arms')).toEqual([BOW, SWORD]);
    expect(by('other')).toEqual([AMULET, COIN, TOOL, POT]);
    expect(groups.edible(BREAD)).toBe(true);
    expect(groups.edible(FLOUR)).toBe(false);
  });
});

describe('foodTotal', () => {
  const MEALS = 4;
  const PROVISIONS = 2;
  const MADE = 2;
  /** `minutes` samples: food made and used at a steady rate, but for the meals of the first `lean`. */
  const stats = (minutes: number, lean = 0) => {
    const ticks = Array.from({ length: minutes }, (_, i) => (i + 1) * TICKS_PER_MINUTE);
    const at = (perMinute: number, idle = 0) => ticks.map((_, i) => Math.max(0, i + 1 - idle) * perMinute);
    const history: PlayerHistoryView = {
      ...historyOf(ticks),
      foodMade: new Map([[BREAD, at(MADE)]]),
      foodUsed: [
        { use: 'men', goodType: FOOD, units: at(MEALS, lean) },
        { use: 'bags', goodType: FOOD, units: at(PROVISIONS) },
      ],
    };
    return { fromTick: 0, history };
  };

  it('counts the provisions used up among the food, and says how long the stock lasts', () => {
    const total = foodTotal(40, stats(5));
    expect(total.flow).toEqual({ produced: MADE, consumed: MEALS + PROVISIONS, balance: -4 });
    expect(total.lasts).toEqual({ kind: 'falls', minutes: 10 });
    expect(total.alert).toBe('low');
    expect(foodTotal(40, stats(1)).lasts).toEqual({ kind: 'early' });
  });

  it('measures the last minutes alone, whatever came before them in the range', () => {
    const LEAN = 30;
    expect(foodTotal(40, stats(LEAN + RECENT_MINUTES, LEAN)).flow?.consumed).toBe(MEALS + PROVISIONS);
  });

  it('stocks the eaten goods alone', () => {
    const row = (goodType: number, stock: number | null): GoodRow => ({
      goodType,
      goodId: undefined,
      name: '',
      stock,
      trend: [],
      flow: null,
      lasts: { kind: 'steady' },
      alert: null,
      inactive: false,
    });
    const edible = (goodType: number): boolean => goodType === FOOD || goodType === BREAD;
    expect(edibleStock([row(FOOD, 30), row(BREAD, 10), row(FLOUR, 99)], edible)).toBe(40);
    expect(edibleStock([row(FOOD, null), row(FLOUR, 99)], edible)).toBeNull();
  });
});
