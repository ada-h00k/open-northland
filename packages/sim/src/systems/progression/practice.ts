import type { ContentSet } from '@open-northland/data';
import { type SettlerIdentity, SettlerProgress } from '../../components/index.js';
import { EXERCISE_ATOMIC_ID } from '../../core/content-index/atomics.js';
import { contentIndex } from '../../core/content-index.js';
import { TICKS_PER_MINUTE } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { ATOMIC_EVENT_TYPE_GET_TRAINING, atomicClip } from '../readviews/animations.js';
import {
  isDruidJob,
  isFighterJob,
  isHunterJob,
  isPriestJob,
  isScoutJob,
  isTraderJob,
} from '../readviews/jobs.js';
import { playedIdentity } from '../readviews/people/played-identity.js';
import { experienceMaxPctOf } from '../readviews/tribes/nation-traits.js';
import { isCarrierJob } from '../stores/index.js';
import { experiencePercentWithPractice } from './bonus.js';

/**
 * Trade practice: a tribe's `practiceHouse` lets its people drill the trade they hold, one session at a
 * time. Each exercise repetition banks its clip's `GET_TRAINING` points in that trade, and the points read
 * as a percent that counts toward the work-efficiency experience of every method of the trade, never
 * toward an unlock. Our rule; the three tuning constants below are the owner's.
 */

/** Percentage points one practice session adds at most before the pupil goes back to work. */
export const PRACTICE_SESSION_PCT = 25;
/** Ticks after his last banked repetition before a settler may start another session: five game minutes. */
export const PRACTICE_COOLDOWN_TICKS = 5 * TICKS_PER_MINUTE;
/** The practice percent a school takes a trade to at most; the rest comes only by work. */
export const PRACTICE_CAP_PCT = 75;
/** Practice points that read as 100 % at the standard learning pace. */
export const PRACTICE_POINTS_TO_MASTERY = 250;

const PERCENT = 100;

/** A practice percent of `points` under the match's learning `slowdown`, in [0, 100]. */
export function practicePercent(points: number, slowdown: number): number {
  if (points <= 0) return 0;
  return Math.min(PERCENT, Math.trunc((points * PERCENT) / (PRACTICE_POINTS_TO_MASTERY * slowdown)));
}

/** The fewest practice points that read as `pct` under `slowdown`. */
function pointsForPercent(pct: number, slowdown: number): number {
  return Math.ceil((pct * PRACTICE_POINTS_TO_MASTERY * slowdown) / PERCENT);
}

/** The fewest practice points that read as {@link PRACTICE_CAP_PCT} under `slowdown`. */
export function practiceCapPoints(slowdown: number): number {
  return pointsForPercent(PRACTICE_CAP_PCT, slowdown);
}

/** The points a session starting at `held` ends on: {@link PRACTICE_SESSION_PCT} more, at most the cap. */
export function practiceSessionEnd(held: number, slowdown: number): number {
  return Math.min(practiceCapPoints(slowdown), held + pointsForPercent(PRACTICE_SESSION_PCT, slowdown));
}

/** The tick from which a settler may start another session; undefined when he may now or never practised. */
export function practiceCoolingUntil(
  progress: { readonly practiceReadyAt?: number | undefined },
  tick: number,
): number | undefined {
  const ready = progress.practiceReadyAt;
  return ready !== undefined && ready > tick ? ready : undefined;
}

/** The practice points banked in `jobType`, 0 for a trade never practised. */
export function practisedPoints(
  progress: { readonly practice?: ReadonlyMap<number, number> | undefined },
  jobType: number,
): number {
  return progress.practice?.get(jobType) ?? 0;
}

/**
 * Whether experience in `jobType` speeds its work or adds to its output: a trade with an experience track
 * that crafts, gathers, farms, fishes or builds. Not carriers, fighters, hunters, traders or scouts, whose
 * skill no work reads, nor a priest, whose blessing reads none, but where `tribe` has a house he crafts in.
 */
export function experiencePaysIn(content: ContentSet, jobType: number, tribe?: number): boolean {
  if (isPriestJob(content, jobType) && (tribe === undefined || !craftsInNation(content, tribe, jobType)))
    return false;
  if (
    isCarrierJob({ content }, jobType) ||
    isFighterJob(content, jobType) ||
    isHunterJob(content, jobType) ||
    isTraderJob(content, jobType) ||
    isScoutJob(content, jobType)
  )
    return false;
  return content.jobExperience.some((track) => track.jobType === jobType);
}

/** Whether some house `tribe` may raise has a recipe `jobType` works. */
function craftsInNation(content: ContentSet, tribe: number, jobType: number): boolean {
  const index = contentIndex(content);
  const houses = index.tribes.get(tribe)?.permissions?.house;
  for (const [building, jobs] of index.operatorJobsByBuilding) {
    if (!jobs.has(jobType) || (index.recipeByProductByBuilding.get(building)?.size ?? 0) === 0) continue;
    if (houses?.includes(building) ?? true) return true;
  }
  return false;
}

/** Whether practice in `jobType` buys anything: a trade {@link experiencePaysIn}, but a druid's. Our rule. */
export function isPractisableTrade(content: ContentSet, jobType: number | null): jobType is number {
  return jobType !== null && !isDruidJob(content, jobType) && experiencePaysIn(content, jobType);
}

/** Whether `tribe`'s people practise their trade in a house of `buildingType`. */
export function tribePractisesAt(content: ContentSet, tribe: number, buildingType: number): boolean {
  return contentIndex(content).tribes.get(tribe)?.practiceHouses.includes(buildingType) === true;
}

/** Whether any tribe practises in a house of `buildingType`. */
export function isPracticeHouseType(content: ContentSet, buildingType: number): boolean {
  return content.tribes.some((tribe) => tribe.practiceHouses.includes(buildingType));
}

/** Why a settler may not practise at a house, as a dialog states it; undefined when he may. A cooling
 *  settler's ready tick is {@link practiceCoolingUntil}. */
export type PracticeRefusal = 'house' | 'trade' | 'mastered' | 'cap' | 'cooldown';

/**
 * The percentage points practice may still add to the work in `jobType` of a settler of `tribe`: the most
 * his nation reads for it minus the lowest reading, work skill plus practice, among the trade's tracks he
 * has skill in; that most without skill in it. At 0 every worked track reads full, so a session buys nothing. Our rule.
 */
function practiceHeadroom(
  content: ContentSet,
  tribe: number,
  jobType: number,
  skill: ReadonlyMap<number, number> | undefined,
  practicePct: number,
): number {
  const maxPct = experienceMaxPctOf(content, tribe, jobType);
  let lowest: number | undefined;
  for (const track of content.jobExperience) {
    if (track.jobType !== jobType) continue;
    const xp = skill?.get(track.typeId) ?? 0;
    if (xp <= 0) continue;
    const reading = experiencePercentWithPractice(xp, practicePct, maxPct);
    lowest = Math.min(lowest ?? maxPct, reading);
  }
  return lowest === undefined ? maxPct : maxPct - lowest;
}

/** The settler state the practice gate reads. */
interface PracticeProgress {
  readonly skill?: ReadonlyMap<number, number> | undefined;
  readonly practice?: ReadonlyMap<number, number> | undefined;
  readonly practiceReadyAt?: number | undefined;
}

/** The percentage points a session in `jobType` would really add to a settler of `tribe`:
 *  {@link PRACTICE_SESSION_PCT}, at most what the cap leaves and the {@link practiceHeadroom}. */
export function practiceSessionGain(
  content: ContentSet,
  tribe: number,
  jobType: number,
  progress: PracticeProgress,
  slowdown: number,
): number {
  const practised = practicePercent(practisedPoints(progress, jobType), slowdown);
  return Math.max(
    0,
    Math.min(
      PRACTICE_SESSION_PCT,
      PRACTICE_CAP_PCT - practised,
      practiceHeadroom(content, tribe, jobType, progress.skill, practised),
    ),
  );
}

/**
 * The plain-state half of the practice gate, which a HUD reads off a snapshot at its `tick` as the order
 * handler does: his tribe practises in houses of `buildingType`, his trade is practisable, its exercise
 * clip earns points and it is not already mastered ({@link practiceHeadroom}), its practice is below the
 * cap, and his last session has cooled down. The handler adds ownership and the walk.
 */
export function practiceRefusal(
  content: ContentSet,
  settler: { readonly tribe: number; readonly jobType: number | null },
  progress: PracticeProgress,
  buildingType: number,
  slowdown: number,
  tick: number,
): PracticeRefusal | undefined {
  if (!tribePractisesAt(content, settler.tribe, buildingType)) return 'house';
  if (!isPractisableTrade(content, settler.jobType)) return 'trade';
  if (exercisePointsPerRepetition(content, playedIdentity(settler.tribe, settler.jobType)) <= 0)
    return 'trade';
  const points = practisedPoints(progress, settler.jobType);
  const practised = practicePercent(points, slowdown);
  if (practiceHeadroom(content, settler.tribe, settler.jobType, progress.skill, practised) <= 0)
    return 'mastered';
  if (points >= practiceCapPoints(slowdown)) return 'cap';
  if (practiceCoolingUntil(progress, tick) !== undefined) return 'cooldown';
  return undefined;
}

/** The training points one exercise repetition earns `settler`: its clip's `GET_TRAINING` values. */
export function exercisePointsPerRepetition(content: ContentSet, settler: SettlerIdentity): number {
  let points = 0;
  for (const event of atomicClip(content, settler, EXERCISE_ATOMIC_ID)?.events ?? [])
    if (event.type === ATOMIC_EVENT_TYPE_GET_TRAINING) points += event.value ?? 0;
  return Math.max(0, points);
}

/**
 * Bank a repetition's `points` of practice in `jobType` for `e` at `tick`, at most to the session's
 * `untilPoints`; true once he stands there, so the session may end. A repetition that banks anything
 * restarts the cooldown, so it runs from the session's last repetition however the session ends.
 */
export function bankPractice(
  world: World,
  e: Entity,
  jobType: number,
  points: number,
  untilPoints: number,
  tick: number,
): boolean {
  const held = practisedPoints(world.get(e, SettlerProgress), jobType);
  const next = Math.max(held, Math.min(untilPoints, held + Math.max(0, points)));
  if (next !== held) {
    const own = world.mut(e, SettlerProgress);
    own.practice ??= new Map();
    own.practice.set(jobType, next);
    own.practiceReadyAt = tick + PRACTICE_COOLDOWN_TICKS;
  }
  return next >= untilPoints;
}
