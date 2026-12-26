import { type ContentSet, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  Age,
  AnimalForm,
  Equipment,
  hasMissionBehaviour,
  isAboardVehicle,
  MissionBehaviour,
  type NeedDrain,
  Person,
  Position,
  Rider,
  Settler,
  type SettlerIdentity,
  SettlerNeeds,
} from '../../../components/index.js';
import type { Component, Entity, World } from '../../../ecs/world.js';
import { holdsBodyNeeds } from '../../equipment/index.js';
import {
  declaresNoTrades,
  isFighterJob,
  isHeroJob,
  settlerIdentity,
  trySettlerIdentity,
} from '../../readviews/index.js';
import { crewsSiegeVehicle, isAboardShip } from '../../readviews/vehicles.js';

// Everything a person's drain class reads, so a write to none of them leaves the class as it was.
export const DRAIN_CLASS_MEMBERSHIP: readonly Component<unknown>[] = [
  AnimalForm,
  Person,
  Settler,
  SettlerNeeds,
  Age,
  MissionBehaviour,
  Rider,
  Position,
  Equipment,
];
export const DRAIN_CLASS_VALUES: readonly Component<unknown>[] = [
  Settler,
  MissionBehaviour,
  Rider,
  Equipment,
];

/** Whether `e` sits inside a siege engine standing on the map, from which he may step out to eat. One riding
 *  a ship lets nobody out, so its crew's bars stand still for the voyage, and so do those of a man a script
 *  controls, who never leaves his seat for a meal. */
function mansSiegeVehicle(world: World, content: ContentSet, e: Entity): boolean {
  if (!isAboardVehicle(world, e) || !crewsSiegeVehicle(world, content, e)) return false;
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE)) return false;
  return world.has(world.get(e, Rider).vehicle, Position);
}

/** Frozen inside a cart or a carried vehicle, hitpoints included (approximation); a ship's passengers eat
 *  and sleep aboard, and a siege engine's crew grows hungry. */
export function frozenInCart(world: World, content: ContentSet, e: Entity): boolean {
  return (
    isAboardVehicle(world, e) && !isAboardShip(world, content, e) && !mansSiegeVehicle(world, content, e)
  );
}

/** Whether `e`'s bars move at all - the one gate the drain and the clip events share. */
export function carriesNeeds(world: World, content: ContentSet, e: Entity): boolean {
  const settler = trySettlerIdentity(world, content, e);
  return settler !== undefined && settlerCarriesNeeds(world, content, e, settler);
}

export function settlerCarriesNeeds(
  world: World,
  content: ContentSet,
  e: Entity,
  settler: SettlerIdentity,
): boolean {
  return (
    !hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NEEDS_FROZEN) &&
    !world.has(e, AnimalForm) &&
    !world.has(e, Age) &&
    !isHeroJob(content, settler.jobType) &&
    !declaresNoTrades(content, settler.tribe)
  );
}

/** The bars a carrying settler drains: a fighter's company is frozen, a siege engine's crew rests as it
 *  rides, and a carried good may hold hunger and fatigue still. */
export function carriedDrain(
  world: World,
  content: ContentSet,
  e: Entity,
  settler: SettlerIdentity,
): NeedDrain {
  const fighter = isFighterJob(content, settler.jobType);
  if (holdsBodyNeeds(world, content, e)) return fighter ? 'held' : 'company';
  if (mansSiegeVehicle(world, content, e)) return 'hunger';
  return fighter ? 'body' : 'all';
}

/** The drain the needs pass leaves on a person while needs are on. */
export function drainClassOf(world: World, content: ContentSet, e: Entity): NeedDrain {
  if (frozenInCart(world, content, e)) return 'none';
  return carriesNeeds(world, content, e)
    ? carriedDrain(world, content, e, settlerIdentity(world, content, e))
    : 'none';
}
