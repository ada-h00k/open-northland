import type { JobRequirementTarget, TribeType } from '@open-northland/data';
import {
  learningSlowdownFactor,
  noteSettlerProgress,
  Settler,
  SettlerProgress,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext } from '../context.js';
import { neededRepeats, rawXpForRepeats, requirementRepeats } from './repeats.js';
import { needRowsFor } from './unlocks.js';

/**
 * Credit `graduate` with the works that lead to a finished school course, as if he had come to it by work: each
 * `needfor*` row of the trade or good taught is topped up to its amount, and so is each row on the way there, of
 * the trades and goods those works are done in. Whatever the same works open is then open to him too. A row of
 * several tracks shares its missing works evenly. Only the count the unlocks read moves, never his skill.
 * Owner's rule, not the original's, which teaches the named trade or good alone.
 */
export function creditCourseWorks(
  world: World,
  ctx: ContentContext,
  graduate: Entity,
  target: JobRequirementTarget,
  typeId: number,
): void {
  const tribe = contentIndex(ctx.content).tribes.get(world.get(graduate, Settler).tribe);
  if (tribe === undefined) return;
  const { experience } = world.mut(graduate, SettlerProgress);
  creditPath(ctx, tribe, experience, learningSlowdownFactor(world), target, typeId, new Set());
  noteSettlerProgress(world, graduate);
}

function creditPath(
  ctx: ContentContext,
  tribe: TribeType,
  experience: Map<number, number>,
  slowdown: number,
  target: JobRequirementTarget,
  typeId: number,
  walked: Set<string>,
): void {
  const step = `${target}:${typeId}`;
  if (walked.has(step)) return;
  walked.add(step);
  for (const row of needRowsFor(tribe, target, typeId)) {
    const { jobExperience } = ctx.content;
    const tracks = row.experienceTypes;
    const missing = neededRepeats(row, slowdown) - requirementRepeats(jobExperience, experience, tracks);
    tracks.forEach((id, i) => {
      const track = contentIndex(ctx.content).jobExperience.get(id);
      // The first tracks take the works an even share leaves over.
      const share = Math.ceil((missing - i) / tracks.length);
      if (share > 0) experience.set(id, (experience.get(id) ?? 0) + rawXpForRepeats(track, share));
      if (track === undefined) return;
      creditPath(ctx, tribe, experience, slowdown, 'job', track.jobType, walked);
      for (const good of track.goodTypes) creditPath(ctx, tribe, experience, slowdown, 'good', good, walked);
    });
  }
}
