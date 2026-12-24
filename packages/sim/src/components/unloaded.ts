import { defineComponent, type Entity, type World } from '../ecs/world.js';
import { CurrentAtomic } from './settler.js';

/**
 * A shooter whose weapon reloads after each shot (`reloadsAfterShot`), from the release until his attack
 * clip has run out. A clip cut short leaves it on him, and his next one starts at the reload.
 */
export const Unloaded = defineComponent<Record<string, never>>('Unloaded', 'combat', { simOnly: true });

/** Whether `e` is loading his weapon in the rest of the clip it shot in, which an order to attack another
 *  target does not cut short. */
export function isReloading(world: World, e: Entity): boolean {
  const effect = world.tryGet(e, CurrentAtomic)?.effect;
  return world.has(e, Unloaded) && effect?.kind === 'attack' && effect.projectile?.reloads === true;
}
