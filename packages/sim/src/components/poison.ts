import { defineComponent, type Entity, type World } from '../ecs/world.js';
import type { LingeringWound } from './lingering-wound.js';

const PERCENT = 100;

/** The marks of strength a poison is shown in. */
export const POISON_STRENGTH_STEPS = 5;
/** Per mille of a body's full hitpoints a second that one mark of strength stands for. */
export const POISON_STEP_PER_MILLE = 5;

/** Poison in a living body. A further poisoned blow adds to what is pending and spreads the whole of it over
 *  its own time again. */
export const Poison = defineComponent<
  LingeringWound & {
    /** `perSecond` against the body's full hitpoints, 1 to {@link POISON_STRENGTH_STEPS}. */
    strength: number;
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
