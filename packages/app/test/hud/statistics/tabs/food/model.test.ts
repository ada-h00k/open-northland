import { type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  averagedRate,
  FLOW_AVERAGE_MINUTES,
  foodKinds,
  foodReasons,
  foodSavers,
  foodSources,
  foodUses,
  usedWithoutSavers,
} from '../../../../../src/hud/statistics/tabs/food/model.js';
import { historyOf, hungerOf } from '../../../../support/statistics.js';

const MINUTE = TICKS_PER_MINUTE;
const FOOD = 16;
const CAKE = 17;
const BREAD = 19;
const FISH = 22;
const MEAD = 43;
const SIPS = 4;
/** Parts of a food bar a unit of food eaten out of a bag gives. */
const CARRIED_MEAL = 40;
const isFood = (good: number): boolean => good === FOOD || good === CAKE;

/** Ten minutes from the game's start, sampled halfway and at the end. */
const TICKS = [5 * MINUTE, 10 * MINUTE];

const history: PlayerHistoryView = {
  ...historyOf(TICKS, { adultMen: [4, 6], soldiers: [12, 12], eatingSoldiers: [10, 10] }),
  foodMade: new Map([
    [FISH, [0, 10]],
    [CAKE, [0, 4]],
    [FOOD, [0, 6]],
    [BREAD, [10, 20]],
  ]),
  foodUsed: [
    { use: 'men', goodType: FOOD, units: [6, 10] },
    { use: 'men', goodType: CAKE, units: [0, 2] },
    { use: 'fighters', goodType: FOOD, units: [0, 5] },
    { use: 'bags', goodType: FOOD, units: [0, 15] },
    { use: 'births', goodType: FOOD, units: [0, 8] },
  ],
  hunger: hungerOf(TICKS, {
    time: [10, 60],
    walking: [0, 20],
    deeds: [0, 40],
    fighterTime: [0, 30],
    fighterWalking: [0, 10],
  }),
};
const stats = { fromTick: 0, history };

describe('food section model', () => {
  it('lists the dishes by good and folds what was made as none into one last kind', () => {
    const kinds = foodKinds(history, isFood);
    expect(kinds.map((kind) => kind.dish)).toEqual([BREAD, FISH, null]);
    expect(kinds.at(-1)?.made).toEqual([0, 10]);
    expect(foodSources(stats, kinds).map(({ perMinute, share }) => [perMinute, share])).toEqual([
      [2, 0.5],
      [1, 0.25],
      [1, 0.25],
    ]);
  });

  it("splits a use by food and times a soldier's meals with his provisions", () => {
    const rows = new Map(foodUses(stats).map((row) => [row.use, row]));
    // Every settlement's uses are listed, a women's row that took nothing too.
    expect([...rows.keys()]).toEqual(['men', 'women', 'fighters', 'bags', 'births']);
    expect(rows.get('women')).toMatchObject({ perMinute: 0, mealEvery: null });
    expect(rows.get('men')).toMatchObject({ perMinute: 1.2, share: 0.3, mealEvery: 5 });
    expect(rows.get('men')?.byFood).toEqual(
      new Map([
        [FOOD, 1],
        [CAKE, 0.2],
      ]),
    );
    expect(rows.get('fighters')?.mealEvery).toBe(5);
    expect(rows.get('bags')?.mealEvery).toBeNull();
  });

  it('charges each group the food it ate by what made it hungry, and a birth whole', () => {
    const shares = new Map(foodReasons(stats).map((row) => [row.reason, row.perMinute]));
    expect(shares.get('time')).toBeCloseTo(0.6);
    expect(shares.get('deeds')).toBeCloseTo(0.4);
    expect(shares.get('walking')).toBeCloseTo(0.2);
    expect(shares.get('fighterTime')).toBeCloseTo(1.5);
    expect(shares.get('fighterWalking')).toBeCloseTo(0.5);
    expect(shares.has('fighterDeeds')).toBe(false);
    expect(shares.get('births')).toBeCloseTo(0.8);
  });

  it('prices what a carried good spared in the meals people ate, a unit over the whole game', () => {
    const view: PlayerHistoryView = {
      ...history,
      // 17 meals gave 850 parts of a bar: 50 a unit of food. A bag's food and a birth are no meals.
      totals: { ...history.totals, mealEnergy: [300, 850] },
      aidUses: new Map([[MEAD, [4, 8]]]),
      aidEnergy: new Map([[MEAD, [100, 300]]]),
    };
    const spared = { fromTick: 0, history: view };
    const [mead, ...others] = foodSavers(spared, () => SIPS, CARRIED_MEAL);
    expect(others).toEqual([]);
    expect(mead).toMatchObject({ goodType: MEAD, perMinute: 0.2, saved: 0.6, each: 3 });
    // 4 units a minute went, 4.6 would have.
    expect(mead?.less).toBeCloseTo(0.6 / 4.6);
    expect(usedWithoutSavers(spared, [0, 40], CARRIED_MEAL)?.at(-1)).toBeCloseTo(8 + 0.8);
  });

  it('prices what was spared by a meal out of the bag until the first meal off a store', () => {
    const view: PlayerHistoryView = {
      ...historyOf(TICKS, { eatingSoldiers: [1, 1] }),
      foodUsed: [{ use: 'bags', goodType: FOOD, units: [0, 1] }],
      aidUses: new Map([[MEAD, [0, SIPS]]]),
      aidEnergy: new Map([[MEAD, [0, 2 * CARRIED_MEAL]]]),
    };
    expect(foodSavers({ fromTick: 0, history: view }, () => SIPS, CARRIED_MEAL)).toMatchObject([
      { goodType: MEAD, each: 2 },
    ]);
  });

  it('averages a rate over the trailing minutes, with no rate at the first sample of a later range', () => {
    const ticks = Array.from({ length: 2 * FLOW_AVERAGE_MINUTES }, (_, i) => (i + 1) * MINUTE);
    const batch = ticks.map((_, i) => (i < FLOW_AVERAGE_MINUTES ? 0 : FLOW_AVERAGE_MINUTES));
    const view = historyOf(ticks);
    expect(averagedRate({ fromTick: 0, history: view }, batch)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
    expect(averagedRate({ fromTick: MINUTE, history: view }, batch)[0]).toBeNull();
  });
});
