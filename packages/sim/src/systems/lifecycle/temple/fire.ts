import { PRAYER_SITE, type StockSlot } from '@open-northland/data';
import {
  Building,
  Health,
  isScriptedEconomySeat,
  ownerOf,
  Stockpile,
  TempleFire,
} from '../../../components/index.js';
import type { Command } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { ContentContext, SystemContext } from '../../context.js';
import { isFinishedPrayerSite, templeFuelSlotOf } from '../../readviews/index.js';
import type { SupplyTally } from '../../stores/index.js';

/**
 * The slot of the oil `temple`'s priests bless with, or undefined when it has none: its type stores
 * nothing, or a map-scripted seat owns it, whose temples keep the original's aura (owner ruling).
 */
function fuelBurnedBy(world: World, ctx: ContentContext, temple: Entity): StockSlot | undefined {
  const type = world.tryGet(temple, Building)?.buildingType;
  const slot = type === undefined ? undefined : templeFuelSlotOf(ctx.content, type);
  if (slot === undefined) return undefined;
  const owner = ownerOf(world, temple);
  return owner !== undefined && isScriptedEconomySeat(world, owner) ? undefined : slot;
}

/** Units of fuel `temple`'s store still takes beyond what it holds and the loads settlers are bringing it;
 *  0 for a temple that stores none. A scripted seat's temple fills once and then holds, using none. */
export function templeFuelShortfall(
  world: World,
  ctx: ContentContext,
  supply: SupplyTally,
  temple: Entity,
): number {
  const type = world.tryGet(temple, Building)?.buildingType;
  const slot = type === undefined ? undefined : templeFuelSlotOf(ctx.content, type);
  if (slot === undefined) return 0;
  const stored = storedFuel(world, temple, slot);
  return Math.max(0, slot.capacity - stored - supply.inboundOf(temple, slot.goodType));
}

/** Record whether `temple`'s fire burns on its {@link TempleFire}, and return it. */
export function tendTempleFire(world: World, ctx: ContentContext, temple: Entity): boolean {
  const owner = ownerOf(world, temple);
  const slot = fuelBurnedBy(world, ctx, temple);
  const fuelGood = slot?.goodType ?? null;
  const held = world.tryGet(temple, TempleFire);
  const doused = slot !== undefined && held?.doused === true;
  let burning = false;
  if (owner !== undefined && isScriptedEconomySeat(world, owner)) {
    const health = world.tryGet(temple, Health);
    burning = health === undefined || health.hitpoints >= health.max;
  } else if (owner !== undefined && slot !== undefined) {
    burning = !doused && storedFuel(world, temple, slot) > 0;
  }
  if (held === undefined) {
    world.add(temple, TempleFire, { burning, doused, fuelGood });
  } else if (held.burning !== burning || held.fuelGood !== fuelGood) {
    const fire = world.mut(temple, TempleFire);
    fire.burning = burning;
    fire.fuelGood = fuelGood;
  }
  return burning;
}

/**
 * A player's order to light `command.building`'s fire or put it out (owner ruling: a fire put out keeps
 * its oil, and the priests bless with what they already carry). Refused for a site, an unowned temple and
 * a house whose fire burns no fuel; the fire follows at the next game second.
 */
export function setTempleFire(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setTempleFire' }>,
): void {
  const temple = command.building;
  if (!world.isAlive(temple) || !isFinishedPrayerSite(world, ctx, temple, PRAYER_SITE.temple)) return;
  const slot = ownerOf(world, temple) === undefined ? undefined : fuelBurnedBy(world, ctx, temple);
  if (slot === undefined) return;
  const doused = !command.lit;
  const held = world.tryGet(temple, TempleFire);
  if (held === undefined) {
    world.add(temple, TempleFire, { burning: false, doused, fuelGood: slot.goodType });
  } else if (held.doused !== doused) {
    world.mut(temple, TempleFire).doused = doused;
  }
}

function storedFuel(world: World, temple: Entity, slot: StockSlot): number {
  return world.tryGet(temple, Stockpile)?.amounts.get(slot.goodType) ?? 0;
}
