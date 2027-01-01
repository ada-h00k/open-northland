import type { BlazeSize, EquipFire } from '@open-northland/data';
import { Ablaze, isLivingBody } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { METAL_ARMOR_MATERIALS } from '../readviews/index.js';
import { drainLingeringWounds } from './lingering-wound.js';

const PERCENT = 100;

/** `fire` in payload objects of its own, for a component to hold. */
export function ownFire(fire: EquipFire): EquipFire {
  return { ...fire, small: { ...fire.small }, big: { ...fire.big } };
}

/** The hitpoints `fire` is worth against a victim of armor `material`: `hit` at once, and each size of fire
 *  once it burns on him. */
export function fireVs(
  fire: EquipFire,
  material: number,
): { readonly hit: number } & Readonly<Record<BlazeSize, number>> {
  const sharePct = METAL_ARMOR_MATERIALS.has(material) ? PERCENT : fire.unmailedPct;
  const worth = (amount: number): number => Math.floor((amount * sharePct) / PERCENT);
  return { hit: worth(fire.damage), small: worth(fire.small.burn), big: worth(fire.big.burn) };
}

/** The chances in percent that a fiery blow which took `damage` of a victim's `maxHealth` lights each size of
 *  fire on him. The share it took, rounded down, raises the chance of any fire, as it does a critical hit's
 *  stun, and is the big one's part of it, so a heavier blow lights both more often and the big one ever more. */
export function ignitionChances(
  fire: EquipFire,
  damage: number,
  maxHealth: number,
): Readonly<Record<BlazeSize, number>> {
  const share = Math.min(PERCENT, Math.floor((damage * PERCENT) / maxHealth));
  const any = Math.min(PERCENT, fire.ignitePct + share);
  const big = Math.floor((any * share) / PERCENT);
  return { big, small: any - big };
}

/** A fire of `hitpoints` to be taken over `seconds`. */
export interface Blaze {
  readonly size: BlazeSize;
  readonly hitpoints: number;
  readonly seconds: number;
}

/** Set `victim` alight on the account of `by` and his side. A body bears one fire: a new one takes the place
 *  of one with no more left to burn, and is lost in one with more. */
export function setAblaze(
  world: World,
  victim: Entity,
  { size, hitpoints, seconds }: Blaze,
  by: Entity | null,
  player: number | null,
): void {
  if (hitpoints <= 0 || !isLivingBody(world, victim)) return;
  if ((world.tryGet(victim, Ablaze)?.pending ?? 0) > hitpoints) return;
  world.add(victim, Ablaze, {
    size,
    pending: hitpoints,
    perSecond: Math.ceil(hitpoints / seconds),
    by,
    player,
  });
}

/** Burn every body alight for a second on the beat. */
export function ablazeSystem(world: World, ctx: SystemContext): void {
  drainLingeringWounds(world, ctx, Ablaze);
}
