import {
  isCivilianJob,
  isMilitaryJob,
  JOB_BABY_FEMALE,
  JOB_BABY_MALE,
  JOB_BUILDER,
  JOB_CHILD_FEMALE,
  JOB_CHILD_MALE,
} from '@open-northland/content/catalog/jobs';
import type { HudPeople } from '@open-northland/render';
import { IDLE_JOB, TICKS_PER_MINUTE, TICKS_PER_SECOND } from '@open-northland/sim';
import { countdownText } from '../countdown.js';

/**
 * The top-right summary's people, split by sex and age off the per-tick HUD model, and the session clock.
 * Membership and scope are the model's: `Owner.player` across the whole map.
 */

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
