import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { strokeWorkFactorPct, toolWorkFactorPct } from '../equipment/index.js';
import {
  creditOf,
  generalTrackFor,
  jobExperiencePercent,
  keepCredit,
  NOVICE_EXPERIENCE_PCT,
  STROKE_HUNDREDTHS,
  swingStepHundredths,
} from '../progression/index.js';
import { personJobOf } from '../readviews/people/stage.js';
import { recordWorkPace } from '../statistics/experience.js';

/** What one hammer swing of `builder` is worth, on a site or a repair, by his experience, raise and tool. */
export interface SwingWorth {
  /** The whole steps it installs, what his last swings left over counted in. */
  readonly steps: number;
  /** The worth of the swing alone, in hundredths of a step. */
  readonly hundredths: number;
  /** The hundredths left over once `steps` are in. */
  readonly spare: number;
}

export function swingWorthOf(world: World, ctx: SystemContext, builder: Entity): SwingWorth {
  const hundredths = swingStepHundredths(
    jobExperiencePercent(world, ctx, builder, null),
    strokeWorkFactorPct(world, ctx, builder, null),
  );
  const done = hundredths + creditOf(world, builder, 'strokes');
  return {
    steps: Math.floor(done / STROKE_HUNDREDTHS),
    hundredths,
    spare: done % STROKE_HUNDREDTHS,
  };
}

/** Settle a swing of `worth` that landed: keep what it left over, and count it against what a novice holding
 *  the same tool gives. */
export function settleSwing(world: World, ctx: SystemContext, builder: Entity, worth: SwingWorth): void {
  keepCredit(world, builder, 'strokes', worth.spare);
  const job = personJobOf(world, ctx.content, builder);
  const track = job === null ? undefined : generalTrackFor(ctx, job);
  if (track === undefined) return;
  const novice = swingStepHundredths(NOVICE_EXPERIENCE_PCT, toolWorkFactorPct(world, ctx, builder));
  recordWorkPace(world, builder, track, worth.hundredths, novice);
}
