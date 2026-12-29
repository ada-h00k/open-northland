import { diag } from '@open-northland/platform/log';
import type { HudModel } from '@open-northland/render';
import { goodRates, type PlayerHistoryView, TICKS_PER_MINUTE } from '@open-northland/sim';
import { samplesTaken } from '../statistics/reads.js';
import {
  foodTotal,
  LASTS_LEAST_SAMPLES,
  RECENT_MINUTES,
  RUNS_OUT_MINUTES,
} from '../statistics/tabs/economy/rows.js';
import { amountOf, groupGoods, type StockGroupId, type StockTally } from './stock.js';

/** `missing`: work or a meal waits for it. `low`: it is used up faster than it comes in and will be gone within
 *  {@link RUNS_OUT_MINUTES}, or it comes in as fast as it goes with next to none left over. */
export type ShortageLevel = 'missing' | 'low';

export interface Shortage {
  readonly level: ShortageLevel;
  /** The minutes the stock lasts at the recent pace; null when there is none to last. */
  readonly minutes: number | null;
}

export interface StockShortages {
  /** By good id, of what houses and workshops use up. */
  readonly goods: ReadonlyMap<string, Shortage>;
  /** All the food together, since any of it feeds anyone. */
  readonly food: Shortage | null;
}

export const NO_SHORTAGES: StockShortages = { goods: new Map(), food: null };

/**
 * Units under which a good that work waits for counts as missing. A few on somebody's back, or in a far
 * store the site cannot reach, neither end a shortage nor make the mark blink. Approximation.
 */
const SCARCE_UNITS = 5;

/** Reaches a sample behind the measured window, which the rates need to count from. */
const HISTORY_MINUTES = RECENT_MINUTES + 2;

const WATCHED_GROUPS: readonly StockGroupId[] = ['crops', 'raw', 'hides', 'building'];
const WATCHED_GOODS: readonly string[] = WATCHED_GROUPS.flatMap(groupGoods);
const FOODS: readonly string[] = groupGoods('food');

/** Minutes of its own use a stock must hold not to count as living from hand to mouth. Approximation. */
const LEAST_COVER_MINUTES = 1;

const MISSING: Shortage = { level: 'missing', minutes: null };

/** A stock's shortage by its pace: `lastsMinutes` at its balance, null while that does not fall, and `recent`,
 *  its last samples. One thin sample may be chance, so a stock that does not fall is judged by them all. */
function shortageOf(
  recent: readonly number[],
  consumedPerMinute: number,
  lastsMinutes: number | null,
): Shortage | null {
  if (consumedPerMinute === 0) return null;
  const stock = recent.at(-1) ?? 0;
  const covers = (units: number): number => units / consumedPerMinute;
  const falling = lastsMinutes !== null && lastsMinutes < RUNS_OUT_MINUTES;
  if (!falling && recent.some((units) => covers(units) >= LEAST_COVER_MINUTES)) return null;
  return { level: 'low', minutes: stock === 0 ? null : falling ? lastsMinutes : covers(stock) };
}

/** What the last {@link RECENT_MINUTES} say of each good's stock. It changes with a sample, once a game
 *  minute, so a mark holds still between them. */
export function shortagesByPace(
  history: PlayerHistoryView,
  fromTick: number,
  typeOf: (goodId: string) => number | undefined,
): StockShortages {
  if (history.ticks.length < LASTS_LEAST_SAMPLES) return NO_SHORTAGES;
  const recentTicks = history.ticks.slice(-LASTS_LEAST_SAMPLES);
  const recentStock = (goodIds: readonly string[]): readonly number[] => {
    const series = goodIds.map((goodId) => {
      const goodType = typeOf(goodId);
      return goodType === undefined ? undefined : history.stock.get(goodType)?.slice(-LASTS_LEAST_SAMPLES);
    });
    return recentTicks.map((_, i) => series.reduce((sum, units) => sum + (units?.[i] ?? 0), 0));
  };
  const goods = new Map<string, Shortage>();
  for (const goodId of WATCHED_GOODS) {
    const goodType = typeOf(goodId);
    if (goodType === undefined) continue;
    const rates = goodRates(history, goodType, RECENT_MINUTES * TICKS_PER_MINUTE);
    if (rates === null) continue;
    const shortage = shortageOf(recentStock([goodId]), rates.consumedPerMinute, rates.lastsMinutes);
    if (shortage !== null) goods.set(goodId, shortage);
  }
  const larder = recentStock(FOODS);
  const { lasts, flow } = foodTotal(larder.at(-1) ?? 0, { fromTick, history });
  const food = shortageOf(larder, flow?.consumed ?? 0, lasts.kind === 'falls' ? lasts.minutes : null);
  return { goods, food };
}

/** A sample's shortage beside the `units` on hand now, up to a game minute later: an empty stock lasts no
 *  minutes, and a stock the sample found empty is short until more than a few units came in. */
function atHand(shortage: Shortage, units: number): Shortage | null {
  if (units === 0) return { level: shortage.level, minutes: null };
  if (shortage.minutes !== null) return shortage;
  return units < SCARCE_UNITS ? { level: shortage.level, minutes: 0 } : null;
}

export interface ShortageWatchDeps {
  readonly history: (player: number, fromTick: number) => Promise<PlayerHistoryView>;
  /** The goods a building site or a workshop of the seat stands waiting for. */
  readonly waitedGoods: () => ReadonlySet<number>;
  /** Whether people grow hungry in this game. */
  readonly needsOn: () => boolean;
  readonly typeOf: (goodId: string) => number | undefined;
}

export interface ShortageWatch {
  /** The shortages of the model's seat; the same object for the same tally until something else changes them. */
  read(model: Pick<HudModel, 'tick' | 'player' | 'population'>, tally: StockTally): StockShortages;
}

/** Follows one seat's shortages: its pace read off the history once per sample, and what its work waits for. */
export function createShortageWatch(deps: ShortageWatchDeps): ShortageWatch {
  let seat: number | null = null;
  let sample = 0;
  let pace = NO_SHORTAGES;
  let last: {
    readonly tally: StockTally;
    readonly pace: StockShortages;
    readonly waited: ReadonlySet<number>;
    readonly shortages: StockShortages;
  } | null = null;

  const readPace = (player: number, tick: number): void => {
    const fromTick = Math.max(0, tick - HISTORY_MINUTES * TICKS_PER_MINUTE);
    const asked = sample;
    deps
      .history(player, fromTick)
      .then((history) => {
        // A switch to another seat, or a newer sample's read, takes this answer's place.
        if (seat === player && sample === asked) pace = shortagesByPace(history, fromTick, deps.typeOf);
      })
      .catch((error: unknown) => diag.warn('hud', `stock history of seat ${player}: ${String(error)}`));
  };

  const judge = (population: number, tally: StockTally, waited: ReadonlySet<number>): StockShortages => {
    const goods = new Map<string, Shortage>();
    for (const goodId of WATCHED_GOODS) {
      const units = amountOf(tally, goodId);
      const goodType = deps.typeOf(goodId);
      const isWaitedFor = goodType !== undefined && waited.has(goodType) && units < SCARCE_UNITS;
      const paced = pace.goods.get(goodId);
      const shortage = isWaitedFor ? MISSING : paced === undefined ? null : atHand(paced, units);
      if (shortage !== null) goods.set(goodId, shortage);
    }
    const larder = FOODS.reduce((sum, goodId) => sum + amountOf(tally, goodId), 0);
    if (larder === 0) return { goods, food: population > 0 && deps.needsOn() ? MISSING : null };
    return { goods, food: pace.food === null ? null : atHand(pace.food, larder) };
  };

  return {
    read: ({ tick, player, population }, tally) => {
      if (player === null) return NO_SHORTAGES;
      if (player !== seat) {
        seat = player;
        sample = 0;
        pace = NO_SHORTAGES;
      }
      const taken = samplesTaken(tick);
      if (taken !== sample) {
        sample = taken;
        readPace(player, tick);
      }
      const waited = deps.waitedGoods();
      if (last === null || last.tally !== tally || last.pace !== pace || last.waited !== waited) {
        last = { tally, pace, waited, shortages: judge(population, tally, waited) };
      }
      return last.shortages;
    },
  };
}

/** Below zero when `a` presses more than `b`: what work waits for, then an empty stock, then the sooner end. */
function byPress(a: Shortage, b: Shortage): number {
  if (a.level !== b.level) return a.level === 'missing' ? -1 : 1;
  return (a.minutes ?? 0) - (b.minutes ?? 0);
}

export interface ShortGood {
  readonly goodId: string;
  readonly shortage: Shortage;
}

/** The goods of `goodIds` that run short, the most pressing first, in the listed order on a tie. */
export function shortGoods(
  goodIds: readonly string[],
  { goods }: Pick<StockShortages, 'goods'>,
): readonly ShortGood[] {
  return goodIds
    .flatMap((goodId) => {
      const shortage = goods.get(goodId);
      return shortage === undefined ? [] : [{ goodId, shortage }];
    })
    .sort((a, b) => byPress(a.shortage, b.shortage));
}
