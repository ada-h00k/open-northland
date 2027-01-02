import type { BlazeSize, EquipFire } from '@open-northland/data';
import { Ablaze, Building, Health, isLivingBody, Position, Vehicle } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { METAL_ARMOR_MATERIALS } from '../../readviews/index.js';
import { drainLingeringWounds } from './lingering-wound.js';

const PERCENT = 100;

/** `fire` in payload objects of its own, for a component to hold. */
export function ownFire(fire: EquipFire): EquipFire {
  const own = ({ small, big }: EquipFire['house']): EquipFire['house'] => ({
    small: { ...small },
    big: { ...big },
  });
  return {
    ...fire,
    ignite: { ...fire.ignite },
    ...own(fire),
    house: own(fire.house),
    vehicle: own(fire.vehicle),
  };
}

/** Percent of its own that the chance of a fire grows by for each percent of the victim's hitpoints the blow
 *  takes: one that takes a third of them lights him twice as often as a scratch. Our balance. */
export const IGNITE_GAIN_PCT = 3;

/** What a fiery blow strikes, as its chance to set it alight reads it. */
export type FireTarget = keyof EquipFire['ignite'];

/** The chance a body of armor `material` catches fire by. */
export function fireTargetOf(material: number): FireTarget {
  return METAL_ARMOR_MATERIALS.has(material) ? 'metal' : 'bare';
}

/** The chances in percent that a fiery blow which took `damage` of `target`'s `maxHealth` lights each size of
 *  fire on it. The share it took, rounded down, raises the chance of any fire and is the big one's part of it.
 *  A single blow hardly dents a building, so there the big fire's part is the share already `missing`. */
export function ignitionChances(
  fire: EquipFire,
  target: FireTarget,
  damage: number,
  maxHealth: number,
  missing = damage,
): Readonly<Record<BlazeSize, number>> {
  const shareOf = (hitpoints: number): number =>
    Math.min(PERCENT, Math.floor((hitpoints * PERCENT) / maxHealth));
  const grown = PERCENT + IGNITE_GAIN_PCT * shareOf(damage);
  const any = Math.min(PERCENT, Math.floor((fire.ignite[target] * grown) / PERCENT));
  const big = Math.floor((any * shareOf(missing)) / PERCENT);
  return { big, small: any - big };
}

/** The fires `e` burns with when it is a building or a vehicle, which a wall is not: our rule. */
export function structureFires(
  world: World,
  fire: EquipFire,
  e: Entity,
): Readonly<Record<BlazeSize, EquipFire['small']>> | undefined {
  if (world.has(e, Building)) return fire.house;
  return world.has(e, Vehicle) ? fire.vehicle : undefined;
}

/** Whether fire takes in `e`: a living body, a standing building or a vehicle. */
function burnable(world: World, e: Entity): boolean {
  if (isLivingBody(world, e)) return true;
  const structure = world.has(e, Building) || world.has(e, Vehicle);
  return structure && (world.tryGet(e, Health)?.hitpoints ?? 0) > 0;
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
  if (hitpoints <= 0 || !burnable(world, victim)) return;
  if ((world.tryGet(victim, Ablaze)?.pending ?? 0) > hitpoints) return;
  world.add(victim, Ablaze, {
    size,
    pending: hitpoints,
    perSecond: Math.ceil(hitpoints / seconds),
    by,
    player,
  });
}

/** Burn every body, building and vehicle alight for a second on the beat. The fire on a vehicle goes out as it
 *  leaves the map, into a ship or into a carrier's hands. Our rule. */
export function ablazeSystem(world: World, ctx: SystemContext): void {
  for (const e of world.canonicalQuery(Ablaze, Vehicle)) {
    if (!world.has(e, Position)) world.remove(e, Ablaze);
  }
  drainLingeringWounds(world, ctx, Ablaze);
}
