import type { EquipPoison } from '@open-northland/data';
import {
  Health,
  isLivingBody,
  POISON_STEP_PER_MILLE,
  POISON_STRENGTH_STEPS,
  Poison,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { drainLingeringWounds } from './lingering-wound.js';

const PERCENT = 100;
const PER_MILLE = 1000;

/** Leave `hitpoints` of poison in `victim`, to be taken over the dose's `seconds`, on the account of `by` and
 *  his side. The latest dose sets the `healingPct` for all the poison in the body. */
export function poison(
  world: World,
  victim: Entity,
  hitpoints: number,
  { seconds, healingPct }: Pick<EquipPoison, 'seconds' | 'healingPct'>,
  by: Entity | null,
  player: number | null,
): void {
  if (hitpoints <= 0 || !isLivingBody(world, victim)) return;
  const pending = (world.tryGet(victim, Poison)?.pending ?? 0) + hitpoints;
  const perSecond = Math.ceil(pending / seconds);
  const step = Math.max(1, Math.floor((world.get(victim, Health).max * POISON_STEP_PER_MILLE) / PER_MILLE));
  world.add(victim, Poison, {
    pending,
    perSecond,
    strength: Math.min(POISON_STRENGTH_STEPS, Math.ceil(perSecond / step)),
    healingPct,
    by,
    player,
  });
}

/** The poison a blow that took `dealt` hitpoints leaves under `dose`: at least one for a wounding blow. */
export function poisonOfBlow(dealt: number, dose: EquipPoison): number {
  return dealt <= 0 ? 0 : Math.max(1, Math.floor((dealt * dose.damagePct) / PERCENT));
}

/** Take a second's poison off every poisoned body on the beat; it also spoils part of every healing sip. */
export function poisonSystem(world: World, ctx: SystemContext): void {
  drainLingeringWounds(world, ctx, Poison);
}
