import type { ContentSet } from '@open-northland/data';
import { systems, TICKS_PER_MINUTE } from '@open-northland/sim';
import type { SeatStatistics } from './reads.js';

/** Game minutes of stock left under which a falling good runs out soon: drawn as a problem. */
export const RUNS_OUT_MINUTES = 10;
/** Game minutes of stock left under which a falling good runs low: drawn as a warning. */
export const RUNS_LOW_MINUTES = 30;
/** Samples a "lasts for" figure waits for, so the first minutes' start-up is not read as a trend. */
export const LASTS_LEAST_SAMPLES = 3;

/** How long a good's stock lasts: a falling one's minutes, a steady or growing one, or too early to say. */
export type GoodLasts =
  | { readonly kind: 'falls'; readonly minutes: number }
  | { readonly kind: 'steady' }
  | { readonly kind: 'early' };

/** A falling good about to run out, or running low; null for neither. */
export type GoodAlert = 'out' | 'low' | null;

/** A good's flow over the shown range, in units per minute. */
export interface GoodFlow {
  readonly produced: number;
  readonly consumed: number;
  readonly balance: number;
}

/**
 * A cumulative counter's growth per minute between each sample and the one before it. The first sample
 * of a view that starts at the game's start grows from zero; of any other view it has no rate (null).
 */
export function perMinute(
  ticks: readonly number[],
  counter: readonly number[],
  fromGameStart: boolean,
): (number | null)[] {
  return ticks.map((tick, index) => {
    const before = index === 0 ? (fromGameStart ? 0 : undefined) : ticks[index - 1];
    if (before === undefined || tick <= before) return null;
    const grown = (counter[index] ?? 0) - (index === 0 ? 0 : (counter[index - 1] ?? 0));
    return grown / ((tick - before) / TICKS_PER_MINUTE);
  });
}

export function alertOf(lasts: GoodLasts): GoodAlert {
  if (lasts.kind !== 'falls') return null;
  if (lasts.minutes < RUNS_OUT_MINUTES) return 'out';
  return lasts.minutes < RUNS_LOW_MINUTES ? 'low' : null;
}

/** `stock` with each dish's units moved onto the food it becomes: a dish at its maker is held as that
 *  food, the good the history counts it under, never as a row of its own. */
export function asStockedForms(content: ContentSet, stock: ReadonlyMap<number, number>): Map<number, number> {
  const forms = new Map<number, number>();
  for (const [good, units] of stock) {
    const form = systems.edibleGoodFormOf(content, good);
    forms.set(form, (forms.get(form) ?? 0) + units);
  }
  return forms;
}

/** Game minutes back that a food total's flow is measured over, whatever range is shown: how the settlement
 *  feeds itself now, not how it did on the way here. */
export const RECENT_MINUTES = 10;

type FlowStats = Pick<SeatStatistics, 'fromTick' | 'history'>;
type CounterRate = (counter: readonly number[]) => number;

/** Growth per minute of a cumulative counter from the sample `from` to the last one, -1 standing for the
 *  game's start. Null without the time to measure over. */
function rateSince(ticks: readonly number[], from: number): CounterRate | null {
  const last = ticks.at(-1);
  const start = from < 0 ? 0 : ticks[from];
  if (last === undefined || start === undefined || last <= start) return null;
  const minutes = (last - start) / TICKS_PER_MINUTE;
  return (counter) => ((counter.at(-1) ?? 0) - (from < 0 ? 0 : (counter[from] ?? 0))) / minutes;
}

/** The sample a view's counters grow from: the game's start when the view reaches it, else its first. */
const firstBase = (stats: FlowStats): number => (stats.fromTick === 0 ? -1 : 0);

/** A cumulative counter's growth per minute over the shown range; null without the samples for it. */
export function rangeRate(stats: FlowStats): CounterRate | null {
  return rateSince(stats.history.ticks, firstBase(stats));
}

/** {@link rangeRate} over the last {@link RECENT_MINUTES}, or as far back as the view reaches. */
function recentRate(stats: FlowStats): CounterRate | null {
  const { ticks } = stats.history;
  const since = (ticks.at(-1) ?? 0) - RECENT_MINUTES * TICKS_PER_MINUTE;
  let from = firstBase(stats);
  while (from + 1 < ticks.length && (ticks[from + 1] as number) <= since) from++;
  return rateSince(ticks, from);
}

/** All the food together: its stock, how it is made and used of late, and how long it lasts at that. */
export interface FoodTotal {
  readonly stock: number | null;
  readonly flow: GoodFlow | null;
  readonly lasts: GoodLasts;
  readonly alert: GoodAlert;
}

/** `stock` units of food read as one good. What was used counts the food soldiers ate out of their bags, which
 *  left the stock earlier. */
export function foodTotal(stock: number | null, stats: FlowStats): FoodTotal {
  const { history } = stats;
  const rate = recentRate(stats);
  let flow: GoodFlow | null = null;
  if (rate !== null) {
    const produced = [...history.foodMade.values()].reduce((sum, units) => sum + rate(units), 0);
    const consumed = history.foodUsed.reduce((sum, { units }) => sum + rate(units), 0);
    flow = { produced, consumed, balance: produced - consumed };
  }
  const lasts: GoodLasts =
    flow === null || history.ticks.length < LASTS_LEAST_SAMPLES
      ? { kind: 'early' }
      : flow.balance < 0
        ? { kind: 'falls', minutes: (stock ?? 0) / -flow.balance }
        : { kind: 'steady' };
  return { stock, flow, lasts, alert: alertOf(lasts) };
}
