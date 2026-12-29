import { type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  createShortageWatch,
  NO_SHORTAGES,
  type ShortageWatch,
  type ShortageWatchDeps,
  shortagesByPace,
  shortGoods,
} from '../../../src/hud/summary/shortages.js';
import type { StockTally } from '../../../src/hud/summary/stock.js';
import { historyOf } from '../../support/statistics.js';

const GOODS = ['wood', 'stone', 'flour', 'brick', 'leather', 'food_simple'];
const typeOf = (goodId: string): number | undefined => {
  const type = GOODS.indexOf(goodId);
  return type === -1 ? undefined : type;
};
const MINUTES = [1, 2, 3, 4];

interface Course {
  readonly stock: readonly number[];
  readonly produced?: readonly number[];
  readonly consumed?: readonly number[];
}
function history(goods: Readonly<Record<string, Course>>, eaten?: readonly number[]): PlayerHistoryView {
  const none = MINUTES.map(() => 0);
  const by = (pick: (course: Course) => readonly number[] | undefined) =>
    new Map(Object.entries(goods).map(([id, course]) => [GOODS.indexOf(id), pick(course) ?? none]));
  const base = historyOf(MINUTES.map((minute) => minute * TICKS_PER_MINUTE));
  return {
    ...base,
    stock: by((course) => course.stock),
    produced: by((course) => course.produced),
    consumed: by((course) => course.consumed),
    foodUsed:
      eaten === undefined ? [] : [{ use: 'fighters', goodType: GOODS.indexOf('food_simple'), units: eaten }],
  };
}
const paceOf = (view: PlayerHistoryView) => shortagesByPace(view, 0, typeOf);

describe('shortagesByPace', () => {
  it('warns of a good that lasts under ten minutes at its pace, and of none that is not used', () => {
    const { goods } = paceOf(
      history({
        wood: { stock: [40, 30, 20, 10], consumed: [10, 20, 30, 40] },
        stone: { stock: [400, 390, 380, 370], consumed: [10, 20, 30, 40] },
        leather: { stock: [0, 0, 0, 0] },
      }),
    );
    expect([...goods]).toEqual([['wood', { level: 'low', minutes: 1 }]]);
  });

  it('marks a good used as fast as it is made with next to none left, but not one thin for a single sample', () => {
    const inStep = { produced: [2, 4, 6, 8], consumed: [2, 4, 6, 8] };
    const { goods } = paceOf(
      history({ flour: { stock: [3, 1, 0, 1], ...inStep }, brick: { stock: [3, 2, 4, 0], ...inStep } }),
    );
    expect([...goods]).toEqual([['flour', { level: 'low', minutes: 0.5 }]]);
  });

  it('judges the food as a whole', () => {
    const eaten = [5, 10, 15, 20];
    expect(paceOf(history({ food_simple: { stock: [40, 35, 30, 25] } }, eaten)).food).toEqual({
      level: 'low',
      minutes: 5,
    });
  });
});

describe('createShortageWatch', () => {
  const TICK = 4 * TICKS_PER_MINUTE + 1;
  const at = { tick: TICK, player: 0, population: 3 };
  const tally = (amounts: Readonly<Record<string, number>>): StockTally => ({
    amounts: new Map(Object.entries(amounts)),
    unlisted: [],
  });
  const watchOf = (over: Partial<ShortageWatchDeps> = {}) =>
    createShortageWatch({
      history: () => Promise.resolve(history({})),
      waitedGoods: () => new Set(),
      needsOn: () => true,
      typeOf,
      ...over,
    });

  it('calls a good missing while work waits for it and only a few units are about', () => {
    const watch = watchOf({ waitedGoods: () => new Set([GOODS.indexOf('stone')]) });
    expect(watch.read(at, tally({ stone: 1 })).goods.get('stone')?.level).toBe('missing');
    expect(watch.read(at, tally({ stone: 60 })).goods.size).toBe(0);
  });

  it('calls the food missing the moment there is none, eaten lately or not, where people grow hungry', () => {
    const food = (watch: ShortageWatch, population: number, units: number) =>
      watch.read({ ...at, population }, tally({ food_simple: units })).food;
    expect(food(watchOf(), 3, 0)).toEqual({ level: 'missing', minutes: null });
    expect(food(watchOf(), 3, 1)).toBeNull();
    expect(food(watchOf(), 0, 0)).toBeNull();
    expect(food(watchOf({ needsOn: () => false }), 3, 0)).toBeNull();
  });

  it('weighs a sample against what is on hand since', async () => {
    const watch = watchOf({
      history: () =>
        Promise.resolve(
          history({
            wood: { stock: [6, 4, 2, 0], consumed: [2, 4, 6, 8] },
            stone: { stock: [8, 6, 4, 2], consumed: [2, 4, 6, 8] },
          }),
        ),
    });
    watch.read(at, tally({}));
    await Promise.resolve();
    const minutes = (amounts: Readonly<Record<string, number>>) => {
      const { goods } = watch.read(at, tally(amounts));
      return ['wood', 'stone'].map((goodId) => goods.get(goodId)?.minutes);
    };
    expect(minutes({ wood: 0, stone: 2 })).toEqual([null, 1]);
    expect(minutes({ wood: 1, stone: 0 })).toEqual([0, null]);
    expect(minutes({ wood: 40, stone: 2 })).toEqual([undefined, 1]);
  });

  it('drops the history of a seat no longer shown', async () => {
    const wood = { wood: { stock: [4, 3, 2, 1], consumed: [1, 2, 3, 4] } };
    const watch = watchOf({ history: (player) => Promise.resolve(history(player === 0 ? wood : {})) });
    const read = (player: number | null) => watch.read({ ...at, player }, tally({ wood: 1 }));
    read(0);
    read(1);
    await Promise.resolve();
    expect(read(1).goods.size).toBe(0);
    expect(read(null)).toEqual(NO_SHORTAGES);
    read(0);
    await Promise.resolve();
    expect(read(0).goods.has('wood')).toBe(true);
  });
});

describe('shortGoods', () => {
  it('puts what work waits for before what runs out, and the sooner end first', () => {
    const goods = new Map([
      ['wood', { level: 'low', minutes: 2 }],
      ['stone', { level: 'low', minutes: 1 }],
      ['mud', { level: 'missing', minutes: null }],
    ] as const);
    const short = shortGoods(['wood', 'iron', 'stone', 'mud'], { goods });
    expect(short.map(({ goodId }) => goodId)).toEqual(['mud', 'stone', 'wood']);
  });
});
