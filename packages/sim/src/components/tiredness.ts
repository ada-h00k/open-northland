import { ONE } from '../core/fixed.js';
import type { Entity, World } from '../ecs/world.js';
import { NEED_DRIVE_THRESHOLD } from '../systems/lifecycle/needs/scale.js';
import { SettlerNeeds, type SettlerNeedsView } from './settler.js';

/** How tired a body fights: Stamina at the drive level or below, or none left at all. */
export type Tiredness = 'rested' | 'tired' | 'spent';

/**
 * `e`'s {@link Tiredness}. Only a body whose bars move tires, so a hero, a monster or an animal stays
 * rested. Reads the stored bar, which the needs pass keeps on the same side of both levels as the derived one.
 */
export function tirednessOf(world: World, e: Entity): Tiredness {
  return tirednessOfNeeds(world.tryGet(e, SettlerNeeds));
}

/** {@link tirednessOf} off a body's stored bars, as a snapshot holds them. */
export function tirednessOfNeeds(needs: SettlerNeedsView | undefined): Tiredness {
  if (needs === undefined || needs.drain === 'none') return 'rested';
  if (needs.fatigue >= ONE) return 'spent';
  return needs.fatigue >= NEED_DRIVE_THRESHOLD ? 'tired' : 'rested';
}

/** The percent of its attack pace a tired body loses (Stamina at the drive level or below). Our rule. */
export const TIRED_ATTACK_DRAG_PCT = 10;
/** The percent of its attack pace a body with no Stamina left loses. Our rule. */
export const SPENT_ATTACK_DRAG_PCT = 20;

/** The percent of its attack pace `tiredness` takes off. */
export function tiredAttackDragPct(tiredness: Tiredness): number {
  switch (tiredness) {
    case 'rested':
      return 0;
    case 'tired':
      return TIRED_ATTACK_DRAG_PCT;
    case 'spent':
      return SPENT_ATTACK_DRAG_PCT;
  }
}
