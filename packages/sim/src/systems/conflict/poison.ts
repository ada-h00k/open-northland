import type { EquipPoison } from '@open-northland/data';
import { isLivingBody, Poison } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { deepenedWound, drainLingeringWounds } from './lingering-wound.js';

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
  const pending = world.tryGet(victim, Poison)?.pending ?? 0;
  const wound = deepenedWound(world, victim, pending, hitpoints, seconds, by, player);
  world.add(victim, Poison, { ...wound, healingPct });
}

/** Take a second's poison off every poisoned body on the beat; it also spoils part of every healing sip. */
export function poisonSystem(world: World, ctx: SystemContext): void {
  drainLingeringWounds(world, ctx, Poison);
}
