import {
  isCivilianJob,
  isMilitaryJob,
  JOB_BABY_FEMALE,
  JOB_BABY_MALE,
  JOB_BUILDER,
  JOB_CHILD_FEMALE,
  JOB_CHILD_MALE,
} from '@open-northland/content/catalog/jobs';
import type { HudModel, HudPeople } from '@open-northland/render';
import { IDLE_JOB, systems, TICKS_PER_MINUTE, TICKS_PER_SECOND } from '@open-northland/sim';
import { countdownText } from '../countdown.js';

/**
 * The top-right summary's figures, read off the per-tick {@link HudModel}: the seat's people split by
 * sex and age, its stock folded into five categories, and the session clock. Membership and scope are
 * the model's: `Owner.player` across the whole map, every store the seat owns.
 */

export type SummaryCategoryId = 'food' | 'materials' | 'armament' | 'equipment' | 'other';

export interface SummaryCategorySpec {
  readonly id: SummaryCategoryId;
  /** The good whose icon stands for the category on the bar. */
  readonly icon: string;
  /** The goods the breakdown lists, in reading order, one array per column. With none on hand, a good
   *  the seat's nation makes still shows, as a zero, and any other is left out. */
  readonly columns: readonly (readonly string[])[];
}

/**
 * The five categories and their rows. Our approximation, keyed by the goods' stable string ids: no such
 * grouping exists in `goodtypes.ini`.
 * A stocked good outside every list joins "other", so nothing on hand goes unreported. Food lists the
 * two edibles the larders slot (`food_simple`, `food_extra`) rather than the dishes: a dish still in
 * its bakery or farm is counted as the edible it leaves as (`EDIBLE_FORM_BY_DISH`), so bread never
 * shows beside the loaf it becomes, and candy never doubles the cake it shares a name with. A good no
 * nation makes is not listed: a zero of it says nothing.
 */
export const SUMMARY_CATEGORIES: readonly SummaryCategorySpec[] = [
  {
    id: 'food',
    icon: 'food_simple',
    columns: [['wheat', 'flour', 'food_simple', 'food_extra', 'honey', 'mead', 'beer', 'spice']],
  },
  {
    id: 'materials',
    icon: 'wood',
    columns: [
      ['wood', 'stone', 'mud', 'iron', 'gold', 'mushroom', 'leather', 'wool'],
      ['brick', 'tile', 'pillar', 'ornament', 'holy_oil'],
    ],
  },
  {
    id: 'armament',
    icon: 'sword_short',
    columns: [
      [
        'sword_short',
        'sword_long',
        'bow_short',
        'bow_long',
        'crossbow',
        'spear_wooden',
        'spear_iron',
        'javelin',
        'throwing_axe',
      ],
      ['armor_wool', 'armor_leather', 'armor_chain', 'armor_plate'],
    ],
  },
  {
    id: 'equipment',
    icon: 'shoes',
    columns: [['shoes', 'tool_wooden', 'tool_iron', 'parchment', 'crockery', 'furniture']],
  },
  {
    id: 'other',
    icon: 'amulet_strength',
    columns: [
      ['herb', 'potion_heal_big', 'balm_heal', 'potion_agility', 'potion_berserker', 'poison', 'greek_fire'],
      ['coin', 'amulet_strength', 'amulet_defense', 'amulet_crithit', 'amulet_speed', 'amulet_wanderer'],
    ],
  },
];

/** The category an unlisted good falls into, but for those of {@link UNLISTED_HOME}. */
const UNLISTED_CATEGORY: SummaryCategoryId = 'other';
/** Unlisted goods with a category of their own. A hunter hut's game is cut up where it lies, so only
 *  the pieces waiting there are worth a row. */
const UNLISTED_HOME: Readonly<Record<string, SummaryCategoryId>> = { game: 'food' };
/** Working stock and live herds are shown by their buildings, not as goods on the bar. */
export const HIDDEN_GOODS: ReadonlySet<string> = new Set(['water', 'sheep', 'cattle', 'goats', 'camels']);
const LISTED_GOODS: ReadonlySet<string> = new Set(SUMMARY_CATEGORIES.flatMap((c) => c.columns.flat()));

export interface SummaryPopulation {
  /** Grown people with the sim's `Female` marker, a woman in a trade included, and everyone else. A
   *  heroine counts as a soldier among the men, as her job fights. */
  readonly women: number;
  readonly men: number;
  /** Everyone in a soldier or hero job, the men without a trade and the rest: together every man. */
  readonly soldiers: number;
  readonly civilians: number;
  readonly workers: number;
  /** The men in the builder job, counted within `workers`. */
  readonly builders: number;
  /** Everyone not yet grown, baby or child, split by sex; disjoint from the adults. */
  readonly children: number;
  readonly girls: number;
  readonly boys: number;
  readonly total: number;
}

const GIRL_JOBS: ReadonlySet<number> = new Set([JOB_BABY_FEMALE, JOB_CHILD_FEMALE]);
const BOY_JOBS: ReadonlySet<number> = new Set([JOB_BABY_MALE, JOB_CHILD_MALE]);

export function summaryPopulation(model: HudPeople): SummaryPopulation {
  let women = 0;
  let men = 0;
  let soldiers = 0;
  let civilians = 0;
  let builders = 0;
  let girls = 0;
  let boys = 0;
  for (const { jobType, count, female } of model.jobs) {
    if (GIRL_JOBS.has(jobType)) girls += count;
    else if (BOY_JOBS.has(jobType)) boys += count;
    else if (isMilitaryJob(jobType)) {
      men += count;
      soldiers += count;
    } else {
      women += female;
      men += count - female;
      if (isCivilianJob(jobType === IDLE_JOB ? null : jobType)) civilians += count - female;
      else if (jobType === JOB_BUILDER) builders += count - female;
    }
  }
  return {
    women,
    men,
    soldiers,
    civilians,
    workers: men - soldiers - civilians,
    builders,
    children: girls + boys,
    girls,
    boys,
    total: model.population,
  };
}

export interface SummaryRow {
  readonly goodId: string;
  readonly amount: number;
}

export interface SummaryCategory {
  readonly id: SummaryCategoryId;
  /** The sum of every row, listed or not. */
  readonly total: number;
  readonly columns: readonly (readonly SummaryRow[])[];
}

/**
 * The seat's stock by category, in the fixed row order. `goodIdOf` names a stock entry's good; an
 * entry it cannot name is not a good the catalog knows and is left out, as is a {@link HIDDEN_GOODS}
 * entry, and a dish is tallied under the edible it becomes. A listed good with nothing on hand shows
 * only where the seat's nation makes it (`madeHere`). Unlisted goods with stock are appended to the
 * shorter column of their category (the first on a tie), in the model's ascending-id order.
 */
export function summaryStocks(
  model: HudModel,
  goodIdOf: (goodType: number) => string | undefined,
  madeHere: (goodId: string) => boolean,
): readonly SummaryCategory[] {
  const amounts = new Map<string, number>();
  for (const { goodType, amount } of model.stocks) {
    const dishId = goodIdOf(goodType);
    if (dishId === undefined) continue;
    const goodId = systems.EDIBLE_FORM_BY_DISH.get(dishId) ?? dishId;
    amounts.set(goodId, (amounts.get(goodId) ?? 0) + amount);
  }
  const unlisted: SummaryRow[] = [...amounts]
    .filter(([goodId, amount]) => !LISTED_GOODS.has(goodId) && !HIDDEN_GOODS.has(goodId) && amount > 0)
    .map(([goodId, amount]) => ({ goodId, amount }));

  return SUMMARY_CATEGORIES.map((category) => {
    const columns = category.columns.map((column) =>
      column
        .map((goodId) => ({ goodId, amount: amounts.get(goodId) ?? 0 }))
        .filter(({ goodId, amount }) => amount > 0 || madeHere(goodId)),
    );
    const own = unlisted.filter(({ goodId }) => (UNLISTED_HOME[goodId] ?? UNLISTED_CATEGORY) === category.id);
    if (own.length > 0) {
      const shortest = columns.reduce((best, column) => (column.length < best.length ? column : best));
      shortest.push(...own);
    }
    const total = columns.flat().reduce((sum, row) => sum + row.amount, 0);
    return { id: category.id, total, columns };
  });
}

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/** Elapsed simulation time of a tick count as `h:mm:ss`, hours always shown so the bar never
 *  re-flows at the first hour. Ticks are the session's, so a save, a load, a speed change and a pause
 *  all read back as the sim advanced. */
export function formatSimClock(tick: number): string {
  const totalSeconds = Math.floor(tick / TICKS_PER_SECOND);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  const totalMinutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** Game time of a tick as `h:mm`, whole minutes, hours always shown: `0:05`, `1:24`. */
export function formatSimMinutes(tick: number): string {
  const totalMinutes = Math.floor(tick / TICKS_PER_MINUTE);
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  return `${String(Math.floor(totalMinutes / MINUTES_PER_HOUR))}:${String(minutes).padStart(2, '0')}`;
}

/** The time a peace ending at `endsAt` still holds at `tick` as `m:ss`, minutes unbounded, a started
 *  second counted, so it never reads `0:00` while the peace holds. */
export function formatPeaceLeft(endsAt: number, tick: number): string {
  return countdownText((endsAt - tick) / TICKS_PER_SECOND);
}
