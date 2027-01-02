import {
  anyoneInside,
  isIndestructible,
  Rider,
  unseatPassenger,
  Vehicle,
  type VehicleAttackTarget,
  VehicleDrive,
  VehicleMarchRoute,
  VehicleRoute,
  type VehicleStateView,
  vehicleCommander,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { isShipVehicle } from '../readviews/vehicles.js';
import { cutRoute, keepMarchRoute, refuseMove, routeAhead } from './drive.js';

export function commanderAboard(state: VehicleStateView): boolean {
  return state.passengers[state.passengers.length - 1]?.inside === true;
}

/**
 * Free `rider`'s seat on `vehicle`. A land vehicle left with no commander stops after the leg under way,
 * since no commander means no drive, and its march and target lapse with it; the drive's end still
 * settles it out of a gap. One whose last man inside left a comrade still outside holds its order for him
 * ({@link holdOrderForCrew}). Its own drive into a ship goes on, as the load order needs no crew. A ship
 * sails on: nobody can board one at sea, so stopping it there would strand it for good.
 */
export function vacateSeat(world: World, vehicle: Entity, rider: Entity): void {
  unseatPassenger(world, vehicle, rider);
  const state = world.get(vehicle, Vehicle);
  if (state.task === 'boardsShip') return;
  const helm = world.tryGet(vehicle, VehicleDrive)?.helm;
  if (helm !== undefined && helm !== null) return;
  if (vehicleCommander(state) !== null) {
    if (!anyoneInside(state)) holdOrderForCrew(world, vehicle);
    return;
  }
  dropAttack(world, vehicle);
  cutRoute(world, vehicle);
}

/**
 * Stop a land vehicle nobody is left inside of after the leg under way, and hold what it was doing, a goto,
 * a march or an ordered attack, under `waitsForHuman` for the man who boards it next. A target its own
 * scan picked is let go.
 */
export function holdOrderForCrew(world: World, vehicle: Entity): void {
  const state = world.get(vehicle, Vehicle);
  const { attack, march, heldGoal } = state;
  const drive = world.tryGet(vehicle, VehicleDrive);
  const goto = attack === null && march === null && routeAhead(world, vehicle) > 0 && !drive?.chaseLost;
  if (heldGoal === null && (goto || march !== null || attack?.ordered === true)) {
    const live = world.mut(vehicle, Vehicle);
    if (goto && drive !== undefined) live.heldGoal = { hx: drive.goal.hx, hy: drive.goal.hy };
    live.task = 'waitsForHuman';
  }
  if (drive === undefined) return;
  keepMarchRoute(world, vehicle);
  cutRoute(world, vehicle);
  // The chase of a target let go leaves the guard position where it was.
  if (attack?.ordered === false) world.mut(vehicle, VehicleDrive).chaseLost = true;
}

/** A player's goto or stop supersedes whatever the vehicle was firing at and its march; the stance
 *  stays. */
export function dropAttack(world: World, e: Entity): void {
  endMarch(world, e);
  if (world.get(e, Vehicle).attack === null) return;
  world.mut(e, Vehicle).attack = null;
  settleAttackTask(world, e);
}

/** A vehicle whose target changed stops reading as attacking unless a clip still plays out; the combat
 *  pass ends that one. A drive's own start clears the task, so a clip goes on as a bare reload there. */
export function settleAttackTask(world: World, e: Entity): void {
  const state = world.get(e, Vehicle);
  if (state.task === 'attacks' && state.attackClipStart === null) world.mut(e, Vehicle).task = 'none';
}

/** Whether an ordered attack on `target` goes on until another order: a battered map point never falls, nor
 *  a house a script made indestructible. No other order waits for such a fight. */
export function neverFalls(world: World, target: VehicleAttackTarget): boolean {
  return target.kind === 'ground' || isIndestructible(world, target.entity);
}

/** End an attack-move, the route a fight kept for it with it. */
export function endMarch(world: World, e: Entity): void {
  if (world.get(e, Vehicle).march !== null) world.mut(e, Vehicle).march = null;
  world.remove(e, VehicleMarchRoute);
}

/** Drop a goto or dock point held for the crew, and the route a held goto was judged by; a drive under
 *  way keeps its own. */
export function dropHeldGoal(world: World, e: Entity): void {
  const held = world.get(e, Vehicle);
  if (held.heldGoal !== null || held.heldDock !== null) {
    const live = world.mut(e, Vehicle);
    live.heldGoal = null;
    live.heldDock = null;
  }
  if (!world.has(e, VehicleDrive)) world.remove(e, VehicleRoute);
}

/** Whether the crew an order waits for is inside: every seated rider, the commander among them, but one out
 *  for a meal while another man is aboard. */
export function crewInside(state: VehicleStateView): boolean {
  const manned = anyoneInside(state);
  return state.passengers.every((seat) => seat === null || seat.inside || (manned && seat.away === true));
}

/** Whether an order starts at once instead of waiting for the crew. */
export function readyToGo(ctx: ContentContext, state: VehicleStateView): boolean {
  return crewInside(state) || leavesWithCommander(ctx, state);
}

/** Whether `state` is a land vehicle with its commander aboard, which leaves a second man to catch up. */
export function leavesWithCommander(ctx: ContentContext, state: VehicleStateView): boolean {
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  return type !== undefined && !isShipVehicle(type) && commanderAboard(state);
}

/** Drop an order held for boarding that nobody can answer, with the no-commander note. */
export function lapseHeldOrder(world: World, ctx: SystemContext, e: Entity): void {
  stopAskingCrewIn(world, world.get(e, Vehicle));
  dropHeldGoal(world, e);
  world.mut(e, Vehicle).task = 'none';
  refuseMove(world, ctx, e, 'noCommander');
}

/** Clear the boarding request on every rider still outside, so a lapsed order stops pulling them in. */
export function stopAskingCrewIn(world: World, state: VehicleStateView): void {
  for (const seat of state.passengers) {
    if (seat === null || seat.inside) continue;
    const rider = world.tryGet(seat.entity, Rider);
    if (rider?.boarding === true) world.mut(seat.entity, Rider).boarding = false;
  }
}
