import type { Entity, World } from '../ecs/world.js';
import { Health } from './combat.js';
import { Settler } from './settler.js';

/** The marks of strength a lingering wound is shown in. */
export const WOUND_STRENGTH_STEPS = 5;
/** Per mille of a body's full hitpoints a second that one mark of strength stands for. */
export const WOUND_STEP_PER_MILLE = 5;

/**
 * A wound a body takes over time, a poison in it or a fire on it. Our rule, not the original's: `pending`
 * hitpoints are still to be taken, `perSecond` of them each second. A further such blow adds to `pending`
 * and spreads the whole of it over its own time again.
 */
export interface LingeringWound {
  pending: number;
  perSecond: number;
  /** `perSecond` against the body's full hitpoints, 1 to {@link WOUND_STRENGTH_STEPS}. */
  strength: number;
  /** Who dealt the latest such blow, credited with the death it causes; he may be dead by then. */
  by: Entity | null;
  /** The side of that blow, which outlives him. */
  player: number | null;
}

/** Whether a lingering wound takes in `e`: a living person or beast, never a house, a wall or a vehicle. */
export function isLivingBody(world: World, e: Entity): boolean {
  return world.has(e, Settler) && (world.tryGet(e, Health)?.hitpoints ?? 0) > 0;
}
