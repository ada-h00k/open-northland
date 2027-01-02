import { type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { foodTotal, RECENT_MINUTES } from '../../../src/hud/statistics/rates.js';
import { historyOf } from '../../support/statistics.js';

const FOOD = 6;
const BREAD = 7;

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
});
