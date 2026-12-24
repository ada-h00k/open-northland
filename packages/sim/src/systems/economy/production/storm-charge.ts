import type { SandstormPower } from '@open-northland/data';
import { Building, StormCharge } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { ContentContext } from '../../context.js';

/** The sandstorm `building`'s type calls up; undefined for every other house. */
export function sandstormPowerOf(
  world: World,
  ctx: ContentContext,
  building: Entity,
): SandstormPower | undefined {
  const type = world.tryGet(building, Building)?.buildingType;
  return type === undefined ? undefined : contentIndex(ctx.content).buildings.get(type)?.sandstorm;
}

/** What `goodType` charges at `building`: its sandstorm when that is the good its workers stir up, which
 *  goes into the charge and never onto a shelf. Undefined for an ordinary product. */
export function chargedBy(
  world: World,
  ctx: ContentContext,
  building: Entity,
  goodType: number,
): SandstormPower | undefined {
  const power = sandstormPowerOf(world, ctx, building);
  return power?.chargeGood === goodType ? power : undefined;
}

/** The units of charge `building` holds. */
export function stormChargeOf(world: World, building: Entity): number {
  return world.tryGet(building, StormCharge)?.amount ?? 0;
}

/** Add `units` to `building`'s charge. The part past a full charge is lost, and the units kept are returned. */
export function addStormCharge(world: World, building: Entity, power: SandstormPower, units: number): number {
  const held = stormChargeOf(world, building);
  const amount = Math.min(power.chargeFull, held + units);
  if (amount > held) world.add(building, StormCharge, { amount });
  return amount - held;
}
