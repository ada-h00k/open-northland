import { Settler } from '../../../../../../components/index.js';
import type { Entity, World } from '../../../../../../ecs/world.js';
import { armedWith, targetMaterial } from '../../../../../conflict/weapons.js';
import type { SystemContext } from '../../../../../context.js';
import { soldierTraitsOf } from '../../../../../readviews/index.js';

const PERCENT = 100;

/**
 * The share in percent of a blow that person `victim` takes through what guards him, truncating. Our rule:
 * his weapon's shield (`damageTakenPct`) cuts a blow `atShield`, one from the front or a side that is no war
 * vehicle's stone, and his nation's soldier trait cuts or deepens any blow by the armor he wears.
 */
export function guardedTakenPct(world: World, ctx: SystemContext, victim: Entity, atShield: boolean): number {
  if (!world.has(victim, Settler)) return PERCENT;
  const shield = atShield ? armedWith(world, ctx, victim)?.weapon.damageTakenPct : undefined;
  const worn = soldierTraitsOf(world, ctx.content, victim)?.damageTakenPct[
    String(targetMaterial(world, ctx, victim))
  ];
  return guardedPct(shield ?? PERCENT, worn ?? PERCENT);
}

/** The share in percent a blow keeps through a shield letting `shieldPct` through and a nation's soldier
 *  trait letting `wornPct` through, which may pass 100, truncating. */
export function guardedPct(shieldPct: number, wornPct: number): number {
  return Math.trunc((shieldPct * wornPct) / PERCENT);
}
