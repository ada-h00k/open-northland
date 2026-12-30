import type { HumanJobExperienceType } from '@open-northland/data';
import { learningSlowdownFactor, Settler, SettlerProgress } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import {
  experiencePercentWithPractice,
  generalTrackFor,
  practicePercent,
  practisedPoints,
  trackFor,
} from '../../progression/index.js';
import { experienceMaxPctOf } from '../../readviews/index.js';

/** The track a post of `jobType` trains: the `(job, good)` track when a good is given, else the job's
 *  general one. */
function postTrack(
  ctx: SystemContext,
  jobType: number,
  goodType: number | undefined,
): HumanJobExperienceType | undefined {
  return goodType === undefined ? generalTrackFor(ctx, jobType) : trackFor(ctx, jobType, goodType);
}

/** The experience percent of each settler in a post of `jobType` (gathering `goodType`), for ranking the
 *  men of one trade; 0 when the post trains no track. */
export function experienceRank(
  world: World,
  ctx: SystemContext,
  jobType: number,
  goodType?: number,
): (e: Entity) => number {
  const track = postTrack(ctx, jobType, goodType);
  if (track === undefined) return () => 0;
  return (e) => percentOn(world, ctx, e, track);
}

/** The percent the settler's work on `track` reads, his practice and his nation's most included, whatever
 *  trade he holds now. */
function percentOn(world: World, ctx: SystemContext, e: Entity, track: HumanJobExperienceType): number {
  const progress = world.get(e, SettlerProgress);
  return experiencePercentWithPractice(
    progress.skill?.get(track.typeId) ?? 0,
    practicePercent(practisedPoints(progress, track.jobType), learningSlowdownFactor(world)),
    experienceMaxPctOf(ctx.content, world.get(e, Settler).tribe, track.jobType),
  );
}

/**
 * What a post of `jobType` (gathering `goodType`) makes of a settler's experience: the percent he reads in it
 * less the percent he leaves unused in the trade he holds now. A builder of many hours so keeps building while
 * a green man can take the post, and a smith waiting among the builders goes back to a forge first.
 */
export function postingRank(
  world: World,
  ctx: SystemContext,
  jobType: number,
  goodType?: number,
): (e: Entity) => number {
  const track = postTrack(ctx, jobType, goodType);
  const at = experienceRank(world, ctx, jobType, goodType);
  return (e) => {
    const held = world.get(e, Settler).jobType;
    return at(e) - bestPercent(world, ctx, e, (t) => t !== track && t.jobType === held);
  };
}

/** What the builder reserve makes of a settler's experience: his builder percent less the best he reads in any
 *  other trade, which waits for a post while he builds. */
export function builderRank(world: World, ctx: SystemContext, builderJob: number): (e: Entity) => number {
  const at = experienceRank(world, ctx, builderJob);
  return (e) => at(e) - bestPercent(world, ctx, e, (t) => t.jobType !== builderJob);
}

/** The settler's best percent over the tracks he has worked that `counts` accepts. */
export function bestPercent(
  world: World,
  ctx: SystemContext,
  e: Entity,
  counts: (track: HumanJobExperienceType) => boolean,
): number {
  const tracks = contentIndex(ctx.content).jobExperience;
  let best = 0;
  for (const trackId of world.get(e, SettlerProgress).skill?.keys() ?? []) {
    const track = tracks.get(trackId);
    if (track !== undefined && counts(track)) best = Math.max(best, percentOn(world, ctx, e, track));
  }
  return best;
}

/** The men in the order any trade may take them in: the least experienced first, ascending id on ties. */
export function greenestFirst(world: World, ctx: SystemContext, men: readonly Entity[]): Entity[] {
  return byExperience([...men], (e) => -bestPercent(world, ctx, e, () => true));
}

/** Order `staff` most experienced first by `rank`, ascending entity id on ties, so a cap over the list
 *  keeps the veterans and the kept set never depends on iteration order. Sorts in place through reused
 *  scratch, since a library sort copies the list on every call. */
export function byExperience(staff: Entity[], rank: (e: Entity) => number): Entity[] {
  const n = staff.length;
  if (n < 2) return staff;
  const { ranks, entities, spareRanks, spareEntities } = sortScratch;
  for (let i = 0; i < n; i++) {
    const e = staff[i] as Entity;
    entities[i] = e;
    ranks[i] = rank(e);
  }
  // Bottom-up merge sort between the two scratch pairs; the comparison is a total order, so the result
  // matches any correct sort.
  let fromRanks = ranks;
  let fromEntities = entities;
  let toRanks = spareRanks;
  let toEntities = spareEntities;
  for (let width = 1; width < n; width *= 2) {
    for (let lo = 0; lo < n; lo += 2 * width) {
      const mid = Math.min(lo + width, n);
      const hi = Math.min(lo + 2 * width, n);
      let a = lo;
      let b = mid;
      for (let k = lo; k < hi; k++) {
        const takeA =
          b >= hi ||
          (a < mid &&
            ((fromRanks[a] as number) > (fromRanks[b] as number) ||
              ((fromRanks[a] as number) === (fromRanks[b] as number) &&
                (fromEntities[a] as Entity) < (fromEntities[b] as Entity))));
        const from = takeA ? a++ : b++;
        toRanks[k] = fromRanks[from] as number;
        toEntities[k] = fromEntities[from] as Entity;
      }
    }
    const ranksDone = fromRanks;
    fromRanks = toRanks;
    toRanks = ranksDone;
    const entitiesDone = fromEntities;
    fromEntities = toEntities;
    toEntities = entitiesDone;
  }
  for (let i = 0; i < n; i++) staff[i] = fromEntities[i] as Entity;
  return staff;
}

/** Scratch for {@link byExperience}, grown to the longest list sorted; only its first `n` slots mean
 *  anything during a call. */
const sortScratch = {
  ranks: [] as number[],
  entities: [] as Entity[],
  spareRanks: [] as number[],
  spareEntities: [] as Entity[],
};
