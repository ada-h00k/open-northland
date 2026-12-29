import { CurrentAtomic, Position } from '../../components/index.js';
import type { Fixed } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';

/** Where a shot's target fell before the shot was loosed. */
export interface FallenMark {
  readonly x: Fixed;
  readonly y: Fixed;
}

/** The places of the drained among `drained`, read before the cleanup destroys them. */
export function placesOf(world: World, drained: readonly Entity[]): ReadonlyMap<Entity, FallenMark> {
  const places = new Map<Entity, FallenMark>();
  for (const e of drained) {
    const at = world.tryGet(e, Position);
    if (at !== undefined) places.set(e, { x: at.x, y: at.y });
  }
  return places;
}

/**
 * Write into every bow and crossbow swing at one of `places` that is gone from the world where it fell, so the
 * shot still flies there. Our rule: the original looses nothing at a target that died during the draw, and the
 * arrow on the string vanishes. A thrown good stays in the hand instead (`losesThrow`). Runs only on a tick
 * something died on.
 */
export function rememberFallenMarks(world: World, places: ReadonlyMap<Entity, FallenMark>): void {
  if (places.size === 0) return;
  for (const shooter of world.query(CurrentAtomic)) {
    const { effect } = world.get(shooter, CurrentAtomic);
    if (effect.kind !== 'attack' || effect.projectile === undefined || effect.thrown !== undefined) continue;
    const place = places.get(effect.target);
    if (place === undefined || world.isAlive(effect.target)) continue;
    world.mut(shooter, CurrentAtomic).effect = { ...effect, fallenAt: { x: place.x, y: place.y } };
  }
}
