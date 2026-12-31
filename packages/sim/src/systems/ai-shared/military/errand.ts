import {
  CoinDrillOrder,
  Engagement,
  EquipOrder,
  Fleeing,
  Rider,
  TrainingOrder,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { isTravelling } from '../../movement/nav-state.js';
import { anotherSystemOwns } from '../../settlers/action-owner.js';
import { atomicHoldsSettler } from '../../settlers/atomics/busy.js';

/** Whether `e` is on an errand ({@link onErrand}) or walking: one predicate for every rung that reaches
 *  into the free band, so they cannot disagree about who is free. */
export function spokenFor(world: World, e: Entity): boolean {
  return onErrand(world, e) || isTravelling(world, e);
}

/** Whether another drive owns `e`, or he is on an errand an order would throw away: a walk order or an
 *  employment change strips a drill and an equip run and cancels a running action. A walk is no errand:
 *  a boarding order may take a man the muster walks to the door. */
export function onErrand(world: World, e: Entity): boolean {
  return anotherSystemOwns(world, e) || onGearErrand(world, e) || atomicHoldsSettler(world, e);
}

/** Whether `e` fetches gear or drills, which a walk order would throw away. */
export function onGearErrand(world: World, e: Entity): boolean {
  return world.has(e, EquipOrder) || world.has(e, TrainingOrder) || world.has(e, CoinDrillOrder);
}

/** Whether a band that gathers before it sets out may take `e`: a man merely walking, on an order of the
 *  seat's own as the muster gives, comes along; one who fights, rides, or runs an errand does not, unless
 *  `leavingGear` calls him off a fetch of gear or a drill. */
export function joinsBand(world: World, e: Entity, leavingGear = false): boolean {
  return !(
    world.has(e, Engagement) ||
    world.has(e, Fleeing) ||
    world.has(e, Rider) ||
    (!leavingGear && onGearErrand(world, e)) ||
    atomicHoldsSettler(world, e)
  );
}
