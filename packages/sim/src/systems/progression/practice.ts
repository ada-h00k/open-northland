import type { ContentSet } from '@open-northland/data';
import { SettlerProgress } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { isFighterJob } from '../readviews/jobs.js';
import { EXPERIENCE_MASTERY_XP } from './experience-counters.js';

/**
 * Trade practice: a tribe's `practiceHouse` holds a course in the trade a settler already has. Whoever served it
 * learns that trade faster for good, by work alone as before. Our rule; both constants are the owner's.
 */

/** What the course adds to every work's lesson in the trade, in percent of what the work teaches; a carried
 *  raise adds its own beside it. */
export const PRACTICE_GAIN_PCT = 100;
/** How long the course keeps its pupil inside, at the standard learning pace. */
export const PRACTICE_COURSE_TICKS = 40 * TICKS_PER_SECOND;

/** The settler state the practice gate reads. */
interface PracticeProgress {
  readonly skill?: ReadonlyMap<number, number> | undefined;
  readonly practised?: readonly number[] | undefined;
}

/** Whether he served the course in `jobType`. */
export function hasPractised(progress: PracticeProgress, jobType: number): boolean {
  return progress.practised?.includes(jobType) === true;
}

/** {@link PRACTICE_GAIN_PCT} for a settler who served the course in `jobType`, else 0. */
export function practiceGainPct(world: World, e: Entity, jobType: number): number {
  return hasPractised(world.get(e, SettlerProgress), jobType) ? PRACTICE_GAIN_PCT : 0;
}

/** Whether the experience percent of `jobType` gives its people anything: any trade with an experience track but
 *  a fighter's, whose experience is his fight counter. */
export function experiencePaysIn(content: ContentSet, jobType: number): boolean {
  return !isFighterJob(content, jobType) && content.jobExperience.some((track) => track.jobType === jobType);
}

/** Whether `tribe`'s people practise their trade in a house of `buildingType`. */
export function tribePractisesAt(content: ContentSet, tribe: number, buildingType: number): boolean {
  return contentIndex(content).tribes.get(tribe)?.practiceHouses.includes(buildingType) === true;
}

/** Whether any tribe practises in a house of `buildingType`. */
export function isPracticeHouseType(content: ContentSet, buildingType: number): boolean {
  return content.tribes.some((tribe) => tribe.practiceHouses.includes(buildingType));
}

/** Why a settler may not practise at a house, as a dialog states it; undefined when he may. */
export type PracticeRefusal = 'house' | 'trade' | 'practised' | 'mastered';

/** Whether every track of `jobType` he has skill in is full, so faster learning buys him nothing; false for a
 *  trade he never worked in. */
function mastered(content: ContentSet, jobType: number, skill: PracticeProgress['skill']): boolean {
  let worked = false;
  for (const track of content.jobExperience) {
    if (track.jobType !== jobType) continue;
    const xp = skill?.get(track.typeId) ?? 0;
    if (xp <= 0) continue;
    if (xp < EXPERIENCE_MASTERY_XP) return false;
    worked = true;
  }
  return worked;
}

/**
 * The plain-state half of the practice gate, which a HUD reads off a snapshot as the order handler does: his
 * tribe practises in houses of `buildingType`, experience pays in his trade, he has not served its course yet
 * and has something left to learn. The handler adds ownership and the walk.
 */
export function practiceRefusal(
  content: ContentSet,
  settler: { readonly tribe: number; readonly jobType: number | null },
  progress: PracticeProgress,
  buildingType: number,
): PracticeRefusal | undefined {
  const { tribe, jobType } = settler;
  if (!tribePractisesAt(content, tribe, buildingType)) return 'house';
  if (jobType === null || !experiencePaysIn(content, jobType)) return 'trade';
  if (hasPractised(progress, jobType)) return 'practised';
  return mastered(content, jobType, progress.skill) ? 'mastered' : undefined;
}

/** Enter the served course in `jobType` on `e`, whose list stays ascending. */
export function bankPractice(world: World, e: Entity, jobType: number): void {
  if (hasPractised(world.get(e, SettlerProgress), jobType)) return;
  const progress = world.mut(e, SettlerProgress);
  progress.practised = [...(progress.practised ?? []), jobType].sort((a, b) => a - b);
}
