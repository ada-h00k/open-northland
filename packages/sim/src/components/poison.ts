import { defineComponent, type Entity, type World } from '../ecs/world.js';
import { Health } from './combat.js';
import { Settler } from './settler.js';

const PERCENT = 100;

/** The marks of strength a poison is shown in. */
export const POISON_STRENGTH_STEPS = 5;
/** Per mille of a body's full hitpoints a second that one mark of strength stands for. */
export const POISON_STEP_PER_MILLE = 5;

/**
 * Poison in a living body. Our rule, not the original's: `pending` hitpoints are still to be taken,
 * `perSecond` of them each second. A further poisoned blow adds to `pending` and spreads the whole of
 * it over its own time again.
 */
export const Poison = defineComponent<{
  pending: number;
  perSecond: number;
  /** `perSecond` against the body's full hitpoints, 1 to {@link POISON_STRENGTH_STEPS}. */
  strength: number;
  /** The latest dose's {@link healedOf} percent: what potions and balms still give the body. */
  healingPct: number;
  /** Who left the latest poison, credited with the death it causes; he may be dead by then. */
  by: Entity | null;
  /** The side of that blow, which outlives the poisoner. */
  player: number | null;
}>('Poison', 'combat', { simOnlyFields: ['by', 'player'] });

/** Whether poison takes in `e`: a living person or beast, never a house, a wall or a vehicle. */
export function isPoisonable(world: World, e: Entity): boolean {
  return world.has(e, Settler) && (world.tryGet(e, Health)?.hitpoints ?? 0) > 0;
}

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
