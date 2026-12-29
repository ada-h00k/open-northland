import { type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  createShortageWatch,
  NO_SHORTAGES,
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

  it('judges the food as a whole: fading while some is left, missing once none is', () => {
    const eaten = [5, 10, 15, 20];
    expect(paceOf(history({ food_simple: { stock: [40, 35, 30, 25] } }, eaten)).food).toEqual({
      level: 'low',
      minutes: 5,
    });
    expect(paceOf(history({ food_simple: { stock: [10, 5, 1, 0] } }, eaten)).food?.level).toBe('out');
    expect(paceOf(history({ food_simple: { stock: [0, 0, 0, 0] } })).food).toBeNull();
  });
});

describe('createShortageWatch', () => {
  const tally = (amounts: Readonly<Record<string, number>>): StockTally => ({
    amounts: new Map(Object.entries(amounts)),
    unlisted: [],
  });

  it('calls a good missing while work waits for it and only a few units are about', () => {
    const watch = createShortageWatch({
      history: () => Promise.resolve(history({})),
      waitedGoods: () => new Set([GOODS.indexOf('stone')]),
      typeOf,
    });
    const at = { tick: 0, player: 0 };
    expect(watch.read(at, tally({ stone: 1 })).goods.get('stone')?.level).toBe('out');
    expect(watch.read(at, tally({ stone: 60 })).goods.size).toBe(0);
  });

  it('asks for the history once a sample, and drops the answer for a seat no longer shown', async () => {
    const asked: number[] = [];
    const watch = createShortageWatch({
      history: (player) => {
        asked.push(player);
        return Promise.resolve(history({ wood: { stock: [4, 3, 2, 1], consumed: [1, 2, 3, 4] } }));
      },
      waitedGoods: () => new Set(),
      typeOf,
    });
    const tick = 4 * TICKS_PER_MINUTE + 1;
    const read = (player: number | null, at = tick) => watch.read({ tick: at, player }, tally({}));
    read(0);
    read(0, tick + 1);
    expect(asked).toEqual([0]);
    expect(read(1)).toEqual(NO_SHORTAGES);
    await Promise.resolve();
    expect(asked).toEqual([0, 1]);
    expect(read(1, tick + 2).goods.has('wood')).toBe(true);
    expect(read(null)).toBe(NO_SHORTAGES);
  });
});

describe('shortGoods', () => {
  it('puts what work waits for before what runs out, and the sooner end first', () => {
    const goods = new Map([
      ['wood', { level: 'low', minutes: 2 }],
      ['stone', { level: 'low', minutes: 1 }],
      ['mud', { level: 'out', minutes: null }],
    ] as const);
    const short = shortGoods(['wood', 'iron', 'stone', 'mud'], { goods });
    expect(short.map(({ goodId }) => goodId)).toEqual(['mud', 'stone', 'wood']);
  });
});
