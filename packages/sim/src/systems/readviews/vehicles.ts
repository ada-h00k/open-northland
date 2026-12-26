import {
  BUILDING_KIND,
  type ContentSet,
  ownEntry,
  type VehicleTribeTraits,
  type VehicleType,
} from '@open-northland/data';
import { Building, Rider, Settler, Vehicle } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { Traversal } from '../../nav/terrain/index.js';

/**
 * A ship or boat rather than a land cart or siege engine, keyed on `vehicletypes.ini` `passengervector`: the
 * gangway to the mooring point its riders board by, which only the two ships author.
 */
export function isShipVehicle(vehicle: VehicleType): boolean {
  return vehicle.passengerVector !== undefined;
}

const PERCENT = 100;
const NO_TRIBE_TRAITS: VehicleTribeTraits = {};

/** `tribe`'s departures from `vehicle`; none for a tribe the type does not name. */
export function vehicleTribeTraits(vehicle: VehicleType, tribe: number): VehicleTribeTraits {
  return ownEntry(vehicle.tribes, String(tribe)) ?? NO_TRIBE_TRAITS;
}

/** The passenger slots `vehicle` has as `tribe` builds it; the commander's slot stands beside them. */
export function tribePassengerSlots(vehicle: VehicleType, tribe: number): number {
  return vehicleTribeTraits(vehicle, tribe).passengerSlots ?? vehicle.passengerSlots;
}

/** The full pool `vehicle` has as `tribe` builds it, before the match's unit rule, rounded down. */
export function tribeVehicleHitpoints(vehicle: VehicleType, tribe: number): number {
  const pct = vehicleTribeTraits(vehicle, tribe).hitpointsPct ?? PERCENT;
  return Math.floor((vehicle.hitpoints * pct) / PERCENT);
}

/** The speed in percent of its type's `vehicle` moves at as `tribe` builds it. */
export function tribeVehicleSpeedPct(vehicle: VehicleType, tribe: number): number {
  return vehicleTribeTraits(vehicle, tribe).speedPct ?? PERCENT;
}

/** The speed in percent of its own `vehicle` drives at with its seats taken as `passengers`:
 *  `fullCrewSpeedPct` while every seat's rider is aboard. */
export function crewSpeedPct(
  vehicle: VehicleType,
  passengers: readonly ({ readonly inside: boolean } | null)[],
): number {
  if (vehicle.fullCrewSpeedPct === undefined) return PERCENT;
  return passengers.every((seat) => seat?.inside === true) ? vehicle.fullCrewSpeedPct : PERCENT;
}

/** The type of the vehicle `e` is attached to, or undefined for none. */
function riddenType(world: World, content: ContentSet, e: Entity): VehicleType | undefined {
  const rider = world.tryGet(e, Rider);
  if (rider === undefined || !world.has(e, Settler)) return undefined;
  const state = world.tryGet(rider.vehicle, Vehicle);
  return state === undefined ? undefined : contentIndex(content).vehicles.get(state.vehicleType);
}

/** Whether `e` holds a seat of a siege engine, aboard it or not. */
export function crewsSiegeVehicle(world: World, content: ContentSet, e: Entity): boolean {
  const type = riddenType(world, content, e);
  return type !== undefined && isSiegeVehicle(type);
}

/** Whether `e` is attached to a ship, whose riders' needs run on aboard (a cart's stand still). */
export function isAboardShip(world: World, content: ContentSet, e: Entity): boolean {
  const type = riddenType(world, content, e);
  return type !== undefined && isShipVehicle(type);
}

/** The ground a vehicle moves over: ships sail the water bodies, every other vehicle drives the land. */
export function vehicleTraversal(vehicle: VehicleType): Traversal {
  return isShipVehicle(vehicle) ? 'water' : 'land';
}

/**
 * A siege engine: the land vehicle with no hold, which is the catapult. The original keys the catapult's
 * doubled move period on its type id; the hold-less row is the same vehicle read from the data.
 */
export function isSiegeVehicle(vehicle: VehicleType): boolean {
  return !isShipVehicle(vehicle) && vehicle.stockSlots === 0;
}

/**
 * A warship rather than a trade ship: a ship whose `logicpassenger` list admits a siege engine. Of the two
 * ships only the small one carries the catapult; the big one is the merchant hull.
 */
export function isWarship(content: ContentSet, vehicle: VehicleType): boolean {
  let held = warships.get(vehicle);
  if (held === undefined) {
    const siegeJobs = new Set<number>();
    for (const type of contentIndex(content).vehicles.values())
      if (isSiegeVehicle(type)) siegeJobs.add(type.jobId);
    held = isShipVehicle(vehicle) && vehicle.passengerJobs.some((job) => siegeJobs.has(job));
    warships.set(vehicle, held);
  }
  return held;
}

/** Content-keyed: each vehicle row's {@link isWarship} answer. */
const warships = new WeakMap<VehicleType, boolean>();

/** Whether the vehicle still needs its draught animal: its type recruits one and none has arrived. Such a
 *  vehicle waits under `waitsForAnimal` and refuses a goto with `vehicleNoAnimal`. */
export function awaitsDraughtAnimal(vehicle: VehicleType, state: { readonly harnessed: boolean }): boolean {
  return vehicle.draggingAnimalTribe !== undefined && !state.harnessed;
}

/**
 * The `vehicle`-kind house a workshop raises to make `goodType`, or undefined for an ordinary ware. A
 * vehicle good is never crafted as a recipe cycle or shelved: its production is a hidden construction
 * site of this house beside the workshop (docs/formats/VEHICLES.md "Construction").
 */
export function vehicleHouseOfGood(content: ContentSet, goodType: number): number | undefined {
  return contentIndex(content).goods.get(goodType)?.vehicleHouse;
}

/** Whether `site` is such a house: one that becomes its vehicle once raised. */
export function isVehicleYard(world: World, content: ContentSet, site: Entity): boolean {
  const type = world.tryGet(site, Building)?.buildingType;
  return type !== undefined && contentIndex(content).buildings.get(type)?.kind === BUILDING_KIND.vehicle;
}

/**
 * The vehicle good a nation builds for vehicle good `good`: that good where `allowed` admits it, else the
 * first good, ascending, of a vehicle on the same job it admits, as a nation's own catapult stands in for
 * the catapult. Undefined when it admits none of them.
 */
export function ownVehicleGood(
  content: ContentSet,
  good: number,
  allowed: (good: number) => boolean,
): number | undefined {
  if (allowed(good)) return good;
  return vehicleLinesOf(content).twins.get(good)?.find(allowed);
}

/** The good a workshop makes vehicle type `vehicleType` as, built on its yard; undefined for none. */
export function vehicleGoodOf(content: ContentSet, vehicleType: number): number | undefined {
  return vehicleLinesOf(content).goodOfVehicle.get(vehicleType);
}

interface VehicleLines {
  /** Each vehicle type's good. */
  readonly goodOfVehicle: ReadonlyMap<number, number>;
  /** Each vehicle good's twins: the other vehicle goods whose vehicles share its job, ascending. */
  readonly twins: ReadonlyMap<number, readonly number[]>;
}

const vehicleLinesByContent = new WeakMap<ContentSet, VehicleLines>();

function vehicleLinesOf(content: ContentSet): VehicleLines {
  let lines = vehicleLinesByContent.get(content);
  if (lines === undefined) {
    const index = contentIndex(content);
    const goodOfVehicle = new Map<number, number>();
    const byJob = new Map<number, number[]>();
    for (const row of [...index.goods.values()].sort((a, b) => a.typeId - b.typeId)) {
      const house = row.vehicleHouse === undefined ? undefined : index.buildings.get(row.vehicleHouse);
      const vehicle = house?.vehicleType === undefined ? undefined : index.vehicles.get(house.vehicleType);
      if (vehicle === undefined) continue;
      goodOfVehicle.set(vehicle.typeId, row.typeId);
      byJob.set(vehicle.jobId, [...(byJob.get(vehicle.jobId) ?? []), row.typeId]);
    }
    const twins = new Map<number, readonly number[]>();
    for (const goods of byJob.values())
      for (const good of goods)
        twins.set(
          good,
          goods.filter((other) => other !== good),
        );
    lines = { goodOfVehicle, twins };
    vehicleLinesByContent.set(content, lines);
  }
  return lines;
}
