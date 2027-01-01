import type { EquipFire } from '@open-northland/data';
import { Ablaze, isLivingBody } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { METAL_ARMOR_MATERIALS } from '../readviews/index.js';
import { deepenedWound, drainLingeringWounds } from './lingering-wound.js';

const PERCENT = 100;

/** What `fire` takes from a victim of armor `material`, percent of the blow: `hit` at once and `burn` over
 *  its seconds. */
export function fireSharesVs(
  fire: EquipFire,
  material: number,
): { readonly hit: number; readonly burn: number } {
  const sharePct = METAL_ARMOR_MATERIALS.has(material) ? PERCENT : fire.unmailedPct;
  return {
    hit: Math.floor((fire.damagePct * sharePct) / PERCENT),
    burn: Math.floor((fire.burnPct * sharePct) / PERCENT),
  };
}

/** Set `victim` alight for `hitpoints` more, to be taken over `seconds`, on the account of `by` and his side. */
export function setAblaze(
  world: World,
  victim: Entity,
  hitpoints: number,
  seconds: number,
  by: Entity | null,
  player: number | null,
): void {
  if (hitpoints <= 0 || !isLivingBody(world, victim)) return;
  const pending = world.tryGet(victim, Ablaze)?.pending ?? 0;
  world.add(victim, Ablaze, deepenedWound(world, victim, pending, hitpoints, seconds, by, player));
}

/** Burn every body alight for a second on the beat. */
export function ablazeSystem(world: World, ctx: SystemContext): void {
  drainLingeringWounds(world, ctx, Ablaze);
}
