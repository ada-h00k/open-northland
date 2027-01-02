import { AtomicClock, atomicElapsed, atomicPoseElapsed, CurrentAtomic } from '../../../components/index.js';
import type { FrozenPose } from '../../../core/atomic-effect.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';

/** The clip a body held this tick is caught in, for a viewer to keep it in: the one it runs, or the one
 *  ice or lightning already holds it in. Empty when it runs none. */
export function caughtPose(world: World, ctx: SystemContext, e: Entity): { readonly pose?: FrozenPose } {
  const running = world.tryGet(e, CurrentAtomic);
  const clock = world.tryGet(e, AtomicClock);
  if (running === undefined || clock === undefined) return {};
  if (running.effect.kind === 'frozen' || running.effect.kind === 'shocked') {
    return running.effect.pose === undefined ? {} : { pose: { ...running.effect.pose } };
  }
  return {
    pose: {
      atomicId: running.atomicId,
      elapsed: atomicPoseElapsed(running, atomicElapsed(clock, ctx.tick)),
      duration: running.duration,
      ...(running.clipTicks !== undefined ? { clipTicks: running.clipTicks } : {}),
    },
  };
}
