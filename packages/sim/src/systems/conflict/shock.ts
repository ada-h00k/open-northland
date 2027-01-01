import {
  AtomicClock,
  addCurrentAtomic,
  atomicElapsed,
  CurrentAtomic,
  Health,
  isFrozen,
  Position,
  Settler,
} from '../../components/index.js';
import { eventAt } from '../../core/events.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { ATTACKED_ATOMIC_ID } from '../settlers/atomics/effects/combat/hit/reaction.js';
import { caughtPose } from './caught-pose.js';

/** Tell the viewers that lightning came down on `target`. */
export function announceLightning(world: World, ctx: SystemContext, target: Entity): void {
  const at = world.tryGet(target, Position);
  if (at === undefined) return;
  ctx.events.emit({ kind: 'lightningStruck', target, at: eventAt(at.x, at.y) });
}

/**
 * Hold `e`, a living body with a place on the map, for `ticks` in the pose the lightning caught it in: the
 * clip it ran is lost, no order ends the hold, and the movement system keeps its route, as in a stun. A
 * second bolt starts the hold again. Ice and a stun with longer to run keep the body they hold.
 */
export function shock(world: World, ctx: SystemContext, e: Entity, ticks: number): void {
  if (ticks <= 0 || !world.has(e, Settler) || !world.has(e, Position)) return;
  const health = world.tryGet(e, Health);
  if (health !== undefined && health.hitpoints <= 0) return;
  if (isFrozen(world, e) || stunTicksLeft(world, ctx, e) > ticks) return;
  addCurrentAtomic(world, e, {
    atomicId: ATTACKED_ATOMIC_ID,
    duration: ticks,
    effect: { kind: 'shocked', ...caughtPose(world, ctx, e) },
    targetEntity: null,
    targetTile: null,
  });
}

/** The debug order's bolt: it strikes `target`, a living body on the map, without a wound. */
export function debugShock(world: World, ctx: SystemContext, target: Entity, ticks: number): void {
  const health = world.tryGet(target, Health);
  if (!world.has(target, Settler) || (health !== undefined && health.hitpoints <= 0)) return;
  announceLightning(world, ctx, target);
  shock(world, ctx, target, ticks);
}

function stunTicksLeft(world: World, ctx: SystemContext, e: Entity): number {
  const running = world.tryGet(e, CurrentAtomic);
  const clock = world.tryGet(e, AtomicClock);
  if (running?.effect.kind !== 'stunned' || clock === undefined) return 0;
  return running.duration - atomicElapsed(clock, ctx.tick);
}
