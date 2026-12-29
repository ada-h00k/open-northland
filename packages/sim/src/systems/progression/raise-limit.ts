import type { ContentSet } from '@open-northland/data';
import {
  ASSISTANT_EXPERIENCE_LIMIT_MAX,
  learningSlowdownFactor,
  ProductionCounters,
  type ProductionCountersView,
  productionCountOf,
  Settler,
  SettlerProgress,
  type SettlerProgressView,
} from '../../components/index.js';
import { CIVILIST_JOB } from '../../core/content-index/jobs.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { experienceMaxPctOf, isFighterJob } from '../readviews/index.js';
import { experiencePercentWithPractice, personalFightUnits } from './bonus.js';
import { FIGHT_EXPERIENCE_FULL_UNITS } from './experience.js';
import { practicePercent, practisedPoints } from './practice.js';

const PERCENT = 100;

/** What the assistant's experience limit reads of a man, off the world or a snapshot. */
export interface RaiseTaker {
  readonly tribe: number;
  readonly jobType: number;
  readonly progress: Pick<SettlerProgressView, 'experience' | 'skill' | 'practice'>;
  /** The goods a gatherer is held to; absent leaves him every good of his trade. */
  readonly counters: ProductionCountersView | undefined;
}

/**
 * Whether `taker` has less experience than `limitPct`, so the assistant still hands him a good that raises
 * it. A fighter is read by his fight experience, a worker by his trade's percent as his panel shows it: the
 * best of its tracks, less those of goods he is set not to gather. The top limit stops a worker only at the
 * most his nation reads, which may be above 100. A man without a trade has no limit, as his next trade is
 * not known. Our rule.
 */
export function underExperienceLimit(
  content: ContentSet,
  taker: RaiseTaker,
  limitPct: number,
  learningSlowdown: number,
): boolean {
  const { tribe, jobType, progress, counters } = taker;
  if (jobType === CIVILIST_JOB) return true;
  if (isFighterJob(content, jobType)) {
    return personalFightUnits(progress.experience) * PERCENT < limitPct * FIGHT_EXPERIENCE_FULL_UNITS;
  }
  const most = experienceMaxPctOf(content, tribe, jobType);
  const limit = limitPct >= ASSISTANT_EXPERIENCE_LIMIT_MAX ? most : limitPct;
  const practicePct = practicePercent(practisedPoints(progress, jobType), learningSlowdown);
  for (const track of content.jobExperience) {
    if (track.jobType !== jobType) continue;
    const { goodTypes } = track;
    if (goodTypes.length > 0 && goodTypes.every((good) => productionCountOf(counters, good) < 1)) continue;
    const xp = progress.skill?.get(track.typeId) ?? 0;
    if (experiencePercentWithPractice(xp, practicePct, most) >= limit) return false;
  }
  return true;
}

/** {@link underExperienceLimit} of settler `e`, who holds `jobType`. */
export function settlerUnderExperienceLimit(
  world: World,
  ctx: SystemContext,
  e: Entity,
  jobType: number,
  limitPct: number,
): boolean {
  const progress = world.tryGet(e, SettlerProgress);
  if (progress === undefined) return true;
  const { tribe } = world.get(e, Settler);
  const counters = world.tryGet(e, ProductionCounters);
  const taker = { tribe, jobType, progress, counters };
  return underExperienceLimit(ctx.content, taker, limitPct, learningSlowdownFactor(world));
}
