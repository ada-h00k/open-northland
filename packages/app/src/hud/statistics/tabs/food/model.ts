import {
  FOOD_USES,
  type FoodUse,
  HUNGER_CAUSES,
  type HungerCause,
  type PlayerHistoryView,
  TICKS_PER_MINUTE,
} from '@open-northland/sim';
import type { SeatStatistics } from '../../reads.js';
import { rangeRate } from '../economy/rows.js';

/** What the food section reads. */
export type FoodStats = Pick<SeatStatistics, 'fromTick' | 'history'>;

/** Game minutes a point of the food chart averages the flow over: a kitchen's batches land in steps that
 *  a minute's rate would draw as spikes. */
export const FLOW_AVERAGE_MINUTES = 5;

type Series = readonly number[];

/** `part` of `whole`, 0 of nothing. */
const shareOf = (part: number, whole: number): number => (whole > 0 ? part / whole : 0);

/** One kind of food as it is made: a dish, the crockery that added it to a home's delivery, or null for all
 *  that was made as none. */
export interface FoodKind {
  readonly dish: number | null;
  /** Units made since the game began, at each sample. */
  readonly made: Series;
}

/** Every kind of food the seat ever made, by good type and the rest last: the order the chart
 *  stacks them in, which no rate moves. */
export function foodKinds(history: PlayerHistoryView, isFood: (goodType: number) => boolean): FoodKind[] {
  const ever = [...history.foodMade].filter(([, made]) => (made.at(-1) ?? 0) > 0);
  const dishes = ever
    .filter(([goodType]) => !isFood(goodType))
    .sort(([a], [b]) => a - b)
    .map(([goodType, made]): FoodKind => ({ dish: goodType, made }));
  const rest = ever.filter(([goodType]) => isFood(goodType)).map(([, made]) => made);
  return rest.length === 0 ? dishes : [...dishes, { dish: null, made: summed(history.ticks, rest) }];
}

export interface FoodSource extends FoodKind {
  readonly perMinute: number;
  /** Of all the food made over the range, 0..1. */
  readonly share: number;
}

export function foodSources(stats: FoodStats, kinds: readonly FoodKind[]): FoodSource[] {
  const rate = rangeRate(stats);
  const rates = kinds.map((kind) => (rate === null ? 0 : Math.max(0, rate(kind.made))));
  const total = rates.reduce((sum, perMinute) => sum + perMinute, 0);
  return kinds.map((kind, i) => {
    const perMinute = rates[i] ?? 0;
    return { ...kind, perMinute, share: shareOf(perMinute, total) };
  });
}

/** One use of the food, over every food it took. */
export interface FoodUseRow {
  readonly use: FoodUse;
  readonly perMinute: number;
  /** Food type -> units a minute; a food the use took none of over the range is absent. */
  readonly byFood: ReadonlyMap<number, number>;
  /** Of all the food used over the range, 0..1. */
  readonly share: number;
  /** Minutes one of the people who ate it takes to eat a unit, their number averaged over the range; null
   *  for a use that is no meal and for a soldier's bag, which feeds the soldiers of the row above. */
  readonly mealEvery: number | null;
}

/** The people behind a use, and every use that fed them. */
const EATERS: Partial<
  Record<
    FoodUse,
    { readonly people: 'adultMen' | 'adultWomen' | 'eatingSoldiers'; readonly fed: readonly FoodUse[] }
  >
> = {
  men: { people: 'adultMen', fed: ['men'] },
  women: { people: 'adultWomen', fed: ['women'] },
  fighters: { people: 'eatingSoldiers', fed: ['fighters', 'bags'] },
};

/** `values` averaged over the time each stands for, that since the sample before it: a long game keeps its
 *  older samples further apart. */
function averageOver(ticks: Series, values: Series): number {
  if (values.length < 2) return values[0] ?? 0;
  let sum = 0;
  for (let i = 1; i < values.length; i++) {
    sum += (values[i] as number) * ((ticks[i] as number) - (ticks[i - 1] as number));
  }
  return sum / ((ticks[values.length - 1] as number) - (ticks[0] as number));
}

/** The uses every settlement has, listed before they took any food: an army that eats nothing says so. */
const STANDING_USES: ReadonlySet<FoodUse> = new Set(['men', 'women', 'fighters', 'bags', 'births']);

/** The standing uses and the others that ever took food, in the order of {@link FOOD_USES}. */
export function foodUses(stats: FoodStats): FoodUseRow[] {
  const { history } = stats;
  const rate = rangeRate(stats);
  const rows = FOOD_USES.flatMap((use) => {
    const taken = history.foodUsed.filter((entry) => entry.use === use && (entry.units.at(-1) ?? 0) > 0);
    if (taken.length === 0 && !STANDING_USES.has(use)) return [];
    const byFood = new Map<number, number>();
    for (const { goodType, units } of taken) {
      const perMinute = rate === null ? 0 : rate(units);
      if (perMinute > 0) byFood.set(goodType, perMinute);
    }
    return [{ use, perMinute: [...byFood.values()].reduce((sum, units) => sum + units, 0), byFood }];
  });
  const flowOf = (uses: readonly FoodUse[]): number =>
    rows.reduce((sum, row) => (uses.includes(row.use) ? sum + row.perMinute : sum), 0);
  const total = flowOf(FOOD_USES);
  return rows.map((row) => {
    const eaters = EATERS[row.use];
    const eaten = eaters === undefined ? 0 : flowOf(eaters.fed);
    const people = eaters === undefined ? 0 : averageOver(history.ticks, history.totals[eaters.people]);
    return {
      ...row,
      share: shareOf(row.perMinute, total),
      mealEvery: people > 0 && eaten > 0 ? people / eaten : null,
    };
  });
}

/** Why food was used: what made the people hungry, or a use that is no meal. */
export type FoodReason = HungerCause | Exclude<FoodUse, 'men' | 'women' | 'fighters' | 'bags'>;

export interface FoodReasonRow {
  readonly reason: FoodReason;
  readonly perMinute: number;
  /** Of all the food used over the range, 0..1. */
  readonly share: number;
}

const FIGHTER_REASONS: readonly HungerCause[] = ['fighterTime', 'fighterWalking', 'fighterDeeds'];
const CIVILIAN_REASONS: readonly HungerCause[] = HUNGER_CAUSES.filter(
  (cause) => !FIGHTER_REASONS.includes(cause),
);

/**
 * The food used over the range by what it was used up on. An estimate for the meals: what a group ate is
 * split by what took its Energy over the range, so a meal pays for each cause in proportion, whenever it
 * was eaten. Fighters pay for their own causes, everyone else for the rest. Largest first.
 */
export function foodReasons(stats: FoodStats): FoodReasonRow[] {
  const uses = new Map(foodUses(stats).map((row) => [row.use, row.perMinute]));
  const eaten = (...eaters: readonly FoodUse[]): number =>
    eaters.reduce((sum, use) => sum + (uses.get(use) ?? 0), 0);
  const rate = rangeRate(stats);
  const split = (causes: readonly HungerCause[], food: number): [FoodReason, number][] => {
    const lost = causes.map((cause) => (rate === null ? 0 : Math.max(0, rate(stats.history.hunger[cause]))));
    const total = lost.reduce((sum, bars) => sum + bars, 0);
    // Meals with no hunger counted beside them, such as at a game's first minutes, answer the time.
    return causes.map((cause, i) => [
      cause,
      total > 0 ? food * shareOf(lost[i] ?? 0, total) : i === 0 ? food : 0,
    ]);
  };
  const rows: [FoodReason, number][] = [
    ...split(CIVILIAN_REASONS, eaten('men', 'women')),
    ...split(FIGHTER_REASONS, eaten('fighters', 'bags')),
    ['births', eaten('births')],
    ['crafting', eaten('crafting')],
    ['tribute', eaten('tribute')],
  ];
  const total = rows.reduce((sum, [, perMinute]) => sum + perMinute, 0);
  return rows
    .filter(([, perMinute]) => perMinute > 0)
    .map(([reason, perMinute]) => ({ reason, perMinute, share: shareOf(perMinute, total) }))
    .sort((a, b) => b.perMinute - a.perMinute);
}

/** What one carried good that spares food did for the seat. */
export interface FoodSaverRow {
  readonly goodType: number;
  /** Units of it used up a minute over the range. */
  readonly perMinute: number;
  /** Units of food a minute it spared over the range. */
  readonly saved: number;
  /** How much less food was used for it over the range, 0..1 of what would have been. */
  readonly less: number;
  /** Units of food one unit of it spares, over the whole game, which a short range would leave to chance. */
  readonly each: number;
}

/** The uses whose food was eaten as a meal, which {@link PlayerHistoryView.totals} `mealEnergy` counts. */
const MEALS: readonly FoodUse[] = ['men', 'women', 'fighters'];

/** Units of food a part of a food bar is worth: what a unit gave its eaters on average since the game began,
 *  and until the first meal off a store what one eaten out of a bag gives, `carriedMeal` parts. Null for
 *  content without such a food then. */
function foodPerEnergy(history: PlayerHistoryView, carriedMeal: number | undefined): number | null {
  const eaten = history.foodUsed
    .filter((entry) => MEALS.includes(entry.use))
    .reduce((sum, entry) => sum + (entry.units.at(-1) ?? 0), 0);
  const mealEnergy = history.totals.mealEnergy.at(-1) ?? 0;
  if (eaten > 0 && mealEnergy > 0) return eaten / mealEnergy;
  return carriedMeal === undefined ? null : 1 / carriedMeal;
}

/**
 * The carried goods that spared food, most first. An estimate: the food bars a good gave or kept from being
 * lost, priced by {@link foodPerEnergy}. `usesOf` is how many uses a unit of the good holds.
 */
export function foodSavers(
  stats: FoodStats,
  usesOf: (goodType: number) => number,
  carriedMeal: number | undefined,
): FoodSaverRow[] {
  const { history } = stats;
  const price = foodPerEnergy(history, carriedMeal);
  if (price === null) return [];
  const rate = rangeRate(stats);
  const used = rate === null ? 0 : history.foodUsed.reduce((sum, entry) => sum + rate(entry.units), 0);
  return [...history.aidUses]
    .filter(([, uses]) => (uses.at(-1) ?? 0) > 0)
    .map(([goodType, uses]): FoodSaverRow => {
      const energy = history.aidEnergy.get(goodType) ?? [];
      const units = (uses.at(-1) ?? 0) / usesOf(goodType);
      const saved = rate === null ? 0 : Math.max(0, rate(energy) * price);
      return {
        goodType,
        perMinute: rate === null ? 0 : rate(uses) / usesOf(goodType),
        saved,
        less: shareOf(saved, used + saved),
        each: ((energy.at(-1) ?? 0) * price) / units,
      };
    })
    .sort((a, b) => b.saved - a.saved);
}

/** The food used and the food the carried goods spared, as one rate per sample ({@link averagedRate}): what
 *  would have been used without them. Null while they spared none. */
export function usedWithoutSavers(
  stats: FoodStats,
  used: Series,
  carriedMeal: number | undefined,
): (number | null)[] | null {
  const { history } = stats;
  const price = foodPerEnergy(history, carriedMeal);
  const energy = summed(history.ticks, history.aidEnergy.values());
  if (price === null || (energy.at(-1) ?? 0) === 0) return null;
  const spared = averagedRate(stats, energy);
  return averagedRate(stats, used).map((rate, i) =>
    rate === null ? null : rate + Math.max(0, spared[i] ?? 0) * price,
  );
}

/**
 * A cumulative counter as its rate per minute at each sample, averaged back over
 * {@link FLOW_AVERAGE_MINUTES} or as far as the view reaches. The first sample of a view that starts with
 * the game grows from zero; of any other it has no rate (null).
 */
export function averagedRate(stats: FoodStats, counter: Series): (number | null)[] {
  const { ticks } = stats.history;
  const span = FLOW_AVERAGE_MINUTES * TICKS_PER_MINUTE;
  let from = stats.fromTick === 0 ? -1 : 0;
  return ticks.map((tick, i) => {
    // The latest sample at least the span behind; -1 stands for the game's start.
    while (from + 1 < i && (ticks[from + 1] as number) <= tick - span) from++;
    const start = from < 0 ? 0 : (ticks[from] as number);
    if (tick <= start) return null;
    const before = from < 0 ? 0 : (counter[from] ?? 0);
    return ((counter[i] ?? 0) - before) / ((tick - start) / TICKS_PER_MINUTE);
  });
}

/** Several counters added up sample by sample. */
export function summed(ticks: Series, counters: Iterable<Series>): number[] {
  const sum = ticks.map(() => 0);
  for (const counter of counters)
    for (let i = 0; i < sum.length; i++) sum[i] = (sum[i] ?? 0) + (counter[i] ?? 0);
  return sum;
}
