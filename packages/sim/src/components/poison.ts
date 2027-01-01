import { defineComponent, type Entity, type World } from '../ecs/world.js';
import type { LingeringWound } from './lingering-wound.js';

const PERCENT = 100;

/** Poison in a living body. */
export const Poison = defineComponent<
  LingeringWound & {
    /** The latest dose's {@link healedOf} percent: what potions and balms still give the body. */
    healingPct: number;
  }
>('Poison', 'combat', { simOnlyFields: ['by', 'player'] });

/** What a poisoned body gets of the `hitpoints` a potion's sip or a balm's second holds. */
export function healedUnderPoison(hitpoints: number, healingPct: number): number {
  return Math.trunc((hitpoints * healingPct) / PERCENT);
}

/** What a potion's sip or a balm's second gives `e` of the `hitpoints` it holds: less while poison is at
 *  work in the body. */
export function healedOf(world: World, e: Entity, hitpoints: number): number {
  const poison = world.tryGet(e, Poison);
  return poison === undefined ? hitpoints : healedUnderPoison(hitpoints, poison.healingPct);
}
