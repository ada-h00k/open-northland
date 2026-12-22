import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { toolWorkFactorPct } from '../equipment/index.js';
import {
  buildStepsPerSwing,
  generalTrackFor,
  jobExperiencePercent,
  NOVICE_EXPERIENCE_PCT,
} from '../progression/index.js';
import { personJobOf } from '../readviews/people/stage.js';
import { recordWorkPace } from '../statistics/experience.js';

/** The steps one hammer swing of `builder` is worth, on a site or a repair, by his experience and tool. */
export function swingStepsOf(world: World, ctx: SystemContext, builder: Entity): number {
  return buildStepsPerSwing(
    jobExperiencePercent(world, ctx, builder, null),
    toolWorkFactorPct(world, ctx, builder),
  );
}

/** Count a swing worth `steps` against what a novice holding the same tool gives. */
export function recordSwingPace(world: World, ctx: SystemContext, builder: Entity, steps: number): void {
  const job = personJobOf(world, ctx.content, builder);
  const track = job === null ? undefined : generalTrackFor(ctx, job);
  if (track === undefined) return;
  const novice = buildStepsPerSwing(NOVICE_EXPERIENCE_PCT, toolWorkFactorPct(world, ctx, builder));
  recordWorkPace(world, builder, track, steps, novice);
}
