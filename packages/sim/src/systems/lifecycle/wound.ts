import { Ablaze, DivineCare, Health, Poison } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { startMending } from '../equipment/index.js';

const PERCENT = 100;

/**
 * Take `damage` off `e`'s hitpoints. A survivor wounded deep enough starts the healing he carries
 * ({@link startMending}); nothing he carries softens the blow itself. Our rule, departing from the original's
 * sip that saves from death. Divine Care saves from a `combat` wound alone: hunger and a map's script still
 * kill. Hitpoints a temple raised above the max stay until the damage takes them.
 * Returns whether Divine Care saved him.
 */
export function takeHitpoints(
  world: World,
  ctx: SystemContext,
  e: Entity,
  damage: number,
  cause: 'combat' | 'other' = 'other',
): boolean {
  const health = world.get(e, Health);
  let hitpoints = health.hitpoints - damage;
  const left = hitpoints <= 0 && cause === 'combat' ? hitpointsSaved(world, ctx, e, health.max) : 0;
  if (left > 0) hitpoints = left;
  world.mut(e, Health).hitpoints = Math.max(0, Math.min(Math.max(health.max, health.hitpoints), hitpoints));
  startMending(world, ctx, e);
  return left > 0;
}

/** What Divine Care leaves `e` of a blow that would kill it, spending the care; none without it. It clears the
 *  poison in the body and the fire on it too, which would finish him with no further blow. */
function hitpointsSaved(world: World, ctx: SystemContext, e: Entity, max: number): number {
  const care = world.tryGet(e, DivineCare);
  if (care === undefined || care.until <= ctx.tick) return 0;
  const left = Math.max(1, Math.trunc((max * care.leftPct) / PERCENT));
  world.remove(e, DivineCare);
  world.remove(e, Poison);
  world.remove(e, Ablaze);
  ctx.events.emit({ kind: 'savedByCare', entity: e });
  return left;
}
