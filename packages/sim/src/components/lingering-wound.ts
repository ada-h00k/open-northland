import type { Entity, World } from '../ecs/world.js';
import { Health } from './combat.js';
import { Settler } from './settler.js';

/**
 * A wound a body takes over time, a poison in it or a fire on it. Our rule: `pending` hitpoints are still to
 * be taken, `perSecond` of them each second.
 */
export interface LingeringWound {
  pending: number;
  perSecond: number;
  /** Who dealt the latest such blow, credited with the death it causes; he may be dead by then. */
  by: Entity | null;
  /** The side of that blow, which outlives him. */
  player: number | null;
}

/** Whether `e` is a living person or beast, as all a lingering wound takes in but fire, which also burns
 *  houses and vehicles (`burnable`). */
export function isLivingBody(world: World, e: Entity): boolean {
  return world.has(e, Settler) && (world.tryGet(e, Health)?.hitpoints ?? 0) > 0;
}
