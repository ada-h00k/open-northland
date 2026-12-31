import type { ContentSet, JobRequirement, TribeType } from '@open-northland/data';
import { contentIndex } from '../../core/content-index.js';
import { needRowsFor } from './unlocks.js';

/** The trades and goods, by id, a settler knows after a school course. */
export interface CourseReach {
  readonly job: ReadonlySet<number>;
  readonly good: ReadonlySet<number>;
}

/**
 * What a course in the trade `job`, or in its good `good`, teaches: the trade, the good with every other good of
 * the trade that asks no more works, and the trades and goods on the way to the trade, whose works its own
 * `needforjob` rows ask for. Another trade that asks the same works is not on the way. Owner's rule, not the
 * original's, which teaches the named trade or good alone.
 */
export function courseReach(
  content: ContentSet,
  tribeId: number,
  job: number | undefined,
  good: number | undefined,
): CourseReach {
  const reach = { job: new Set<number>(), good: new Set<number>() };
  const tribe = contentIndex(content).tribes.get(tribeId);
  if (good !== undefined) reach.good.add(good);
  if (job === undefined) return reach;
  reach.job.add(job);
  if (tribe === undefined) return reach;
  if (good !== undefined) {
    const taught = needRowsFor(tribe, 'good', good);
    for (const edge of tribe.jobEnables)
      if (edge.kind === 'good' && edge.jobType === job && asksNoMore(tribe, edge.targetId, taught))
        reach.good.add(edge.targetId);
  }
  for (const row of needRowsFor(tribe, 'job', job)) addWayTo(content, tribe, row, reach);
  return reach;
}

/** Whether `good` waits for works, and for none beyond those of the `taught` rows. */
function asksNoMore(tribe: TribeType, good: number, taught: readonly JobRequirement[]): boolean {
  const rows = needRowsFor(tribe, 'good', good);
  return (
    rows.length > 0 &&
    rows.every((row) =>
      taught.some(
        ({ amount, experienceTypes }) =>
          amount >= row.amount && experienceTypes.every((track) => row.experienceTypes.includes(track)),
      ),
    )
  );
}

/** Add to `reach` the gated trades and goods the works of `row` are done in, and what leads to those. */
function addWayTo(
  content: ContentSet,
  tribe: TribeType,
  row: JobRequirement,
  reach: { readonly job: Set<number>; readonly good: Set<number> },
): void {
  const add = (target: 'job' | 'good', id: number): void => {
    const rows = needRowsFor(tribe, target, id);
    if (rows.length === 0 || reach[target].has(id)) return;
    reach[target].add(id);
    for (const before of rows) addWayTo(content, tribe, before, reach);
  };
  for (const id of row.experienceTypes) {
    const track = contentIndex(content).jobExperience.get(id);
    if (track === undefined) continue;
    add('job', track.jobType);
    for (const good of track.goodTypes) add('good', good);
  }
}
