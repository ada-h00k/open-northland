import type { ContentSet } from '@open-northland/data';
import {
  ASSISTANT_EXPERIENCE_LIMIT_MAX,
  Building,
  JobAssignment,
  learningSlowdownFactor,
  ProductionCounters,
  type ProductionCountersView,
  productionCountOf,
  Settler,
  SettlerProgress,
  type SettlerProgressView,
} from '../../components/index.js';
import { CIVILIST_JOB } from '../../core/content-index/jobs.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isStrokeCountedAtomic } from '../readviews/animations.js';
import {
  experienceMaxPctOf,
  isFighterJob,
  isHunterJob,
  isPriestJob,
  isTraderJob,
} from '../readviews/index.js';
import { classIdentity } from '../readviews/people/played-identity.js';
import { isCarrierJob } from '../stores/index.js';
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
  /** The building type of the workplace he is posted at. */
  readonly workplaceType: number | undefined;
}

/**
 * Whether a raise still helps `taker` in his trade once it can teach him no more, as a tool would (`raisedToolPct`):
 * a carrier's and a trader's work gains nothing from one, nor does a hunter's who plucks his kills where they fall
 * instead of dressing them in a hunters' house, nor a gatherer's who is held to goods he picks up whole. A priest is
 * passed over as with tools, though the pyramid's batches would gain a little.
 */
function raiseServesAsTool(content: ContentSet, taker: RaiseTaker): boolean {
  const { jobType, workplaceType } = taker;
  if (isCarrierJob({ content }, jobType) || isTraderJob(content, jobType)) return false;
  if (isPriestJob(content, jobType)) return false;
  if (!isHunterJob(content, jobType)) return !picksUpAll(content, taker);
  return (
    workplaceType !== undefined && contentIndex(content).buildings.get(workplaceType)?.game !== undefined
  );
}

/** Whether every good `taker` is set to gather comes up whole, by a clip that counts no strokes. */
function picksUpAll(content: ContentSet, { tribe, jobType, counters }: RaiseTaker): boolean {
  const { harvestAtomicByGood } = contentIndex(content);
  const identity = classIdentity(content, tribe, jobType);
  let picks = false;
  for (const track of content.jobExperience) {
    if (track.jobType !== jobType) continue;
    for (const good of track.goodTypes) {
      if (productionCountOf(counters, good) < 1) continue;
      const harvest = harvestAtomicByGood.get(good);
      if (harvest === undefined || isStrokeCountedAtomic(content, identity, harvest)) return false;
      picks = true;
    }
  }
  return picks;
}

/**
 * Whether `taker` has less experience than `limitPct`, so the assistant still hands him a good that raises
 * it. A fighter is read by his fight experience, a worker by his trade's percent as his panel shows it: the
 * best of its tracks, less those of goods he is set not to gather. The top limit stops only those a raise gives
 * nothing any more: they read the most they can, and it does not help their trade as a tool. A man without a trade
 * has no limit, as his next trade is not known. Our rule.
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
  const unlimited = limitPct >= ASSISTANT_EXPERIENCE_LIMIT_MAX;
  if (unlimited && raiseServesAsTool(content, taker)) return true;
  const most = experienceMaxPctOf(content, tribe, jobType);
  const limit = unlimited ? most : limitPct;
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
  const workplace = world.tryGet(e, JobAssignment)?.workplace;
  const workplaceType = workplace === undefined ? undefined : world.tryGet(workplace, Building)?.buildingType;
  const taker = { tribe, jobType, progress, counters, workplaceType };
  return underExperienceLimit(ctx.content, taker, limitPct, learningSlowdownFactor(world));
}
