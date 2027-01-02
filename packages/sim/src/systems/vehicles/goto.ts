import type { AiOrderOrigin } from '../../components/ai/order.js';
import {
  supersedeVehicleOrders,
  Vehicle,
  VehicleDrive,
  VehicleRoute,
  vehicleCommander,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { vehicleAnchor } from '../footprint/index.js';
import { recordAiOrder } from '../orders/ai-lifecycle.js';
import { awaitsDraughtAnimal, isShipVehicle, isSiegeVehicle } from '../readviews/vehicles.js';
import { nodeOf } from './blocks.js';
import { leaveCarrier } from './boarding.js';
import { pinnedTraderAshore, turnToVehicle } from './crew.js';
import { cutRoute, endDrive, reanchorGuard, refuseMove, startVehicleDrive } from './drive.js';
import {
  dropAttack,
  dropHeldGoal,
  endMarch,
  neverFalls,
  readyToGo,
  stopAskingCrewIn,
} from './held-orders.js';
import type { VehicleOrderRoutes } from './order-routes.js';
import { anchorageBy, snapVehicleTarget, vehicleRouteTo } from './route.js';

/**
 * The goto order (`e`): refused with `vehicleNoAnimal` for a cart still waiting on its draught animal,
 * with `vehicleNoCommander` while nobody commands the vehicle and with `vehicleNoPath` when the target
 * snaps to nothing on the vehicle's continent or has no route. A pinned trader who can reach its ship
 * commands it from ashore. A crew still outside is boarded first ({@link readyToGo}): the goal is held under
 * the `waitsForHuman` task and the drive starts once everyone is inside (the original boards its crew ahead
 * of any target). A siege vehicle's attack-move ordered while it shoots at a unit, house or vehicle
 * waits behind that fight (`VehicleMarch.behindFight`). Approximation: the original ignores an
 * off-continent target silently and raises `vehicleNoPath` only from its pathfinder. Returns whether a
 * drive, a held goal or a waiting march now stands. A `silent` order is refused without its note, and a ship
 * only `passing` its goal sails for the very node, whoever lies there.
 */
export function moveVehicle(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'moveVehicle' }>,
  orders?: VehicleOrderRoutes,
  origin?: AiOrderOrigin,
  { silent = false, passing = false }: { readonly silent?: boolean; readonly passing?: boolean } = {},
): boolean {
  const refuse = (reason: Parameters<typeof refuseMove>[3]): void => {
    if (!silent) refuseMove(world, ctx, command.vehicle, reason);
  };
  const terrain = ctx.terrain;
  if (terrain === undefined) return false; // mapless sim: nothing to drive over
  const e = command.vehicle;
  orders?.given(e);
  const state = world.tryGet(e, Vehicle);
  if (state === undefined) return false;
  if (state.carrier !== null && !leaveCarrier(world, ctx, { kind: 'leaveCarrier', vehicle: e })) return false;
  const anchor = vehicleAnchor(world, e);
  if (anchor === null) return false;
  supersedeVehicleOrders(world, e);
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  if (type !== undefined && awaitsDraughtAnimal(type, state)) {
    refuse('noAnimal'); // before the commander gate: nobody can attach to such a cart
    return false;
  }
  if (vehicleCommander(state) === null && pinnedTraderAshore(world, ctx, e) === null) {
    refuse('noCommander');
    return false;
  }
  const marches = command.attackMove === true && type !== undefined && isSiegeVehicle(type);
  // An attack-move leaves a fight under way alone: the march waits behind it instead of driving off.
  const behindFight = marches && shootsAtUnitOrHouse(world, e);
  if (behindFight) endMarch(world, e);
  else dropAttack(world, e);
  const snapped = snapVehicleTarget(world, ctx, terrain, e, { hx: command.x, hy: command.y });
  const goal =
    snapped !== null && !passing && type !== undefined && isShipVehicle(type)
      ? anchorageBy(world, ctx, terrain, e, type, snapped, orders)
      : snapped;
  if (goal === null) {
    refuse('noPath');
    return false;
  }
  if (behindFight) {
    if (vehicleRouteTo(world, ctx, terrain, e, goal, orders) === null) {
      refuse('noPath');
      return false;
    }
  } else if (!sendVehicleTo(world, ctx, terrain, e, goal, orders, silent)) return false;
  if (marches) world.mut(e, Vehicle).march = { goal: nodeOf(terrain, goal), restUntil: 0, behindFight };
  recordAiOrder(world, e, origin);
  return true;
}

/** Whether `e` is shooting at a unit, house or vehicle that can fall: it holds one as its target and plays
 *  its attack clip. */
function shootsAtUnitOrHouse(world: World, e: Entity): boolean {
  const { attack, attackClipStart } = world.get(e, Vehicle);
  return attack !== null && attackClipStart !== null && !neverFalls(world, attack.target);
}

/**
 * Drive `vehicle` to `goal`, a snapped node, or hold the goal under `waitsForHuman` while the crew or
 * the pinned trader is outside, the trader turning to its ship at once. The route is judged now in either
 * case, so an order nobody could drive is refused with `vehicleNoPath` at once instead of after the
 * boarding (approximation: the original's pathfinder runs after the boarding). Returns whether a drive or
 * a held goal now stands.
 */
function sendVehicleTo(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: NodeId,
  orders?: VehicleOrderRoutes,
  silent = false,
): boolean {
  const trader = pinnedTraderAshore(world, ctx, vehicle);
  if (trader !== null || !readyToGo(ctx, world.get(vehicle, Vehicle))) {
    const route = vehicleRouteTo(world, ctx, terrain, vehicle, goal, orders);
    if (route === null) {
      if (!silent) refuseMove(world, ctx, vehicle, 'noPath');
      return false;
    }
    const live = world.mut(vehicle, Vehicle);
    live.heldGoal = nodeOf(terrain, goal);
    live.heldDock = null;
    live.task = 'waitsForHuman';
    // Held for the boarding to drive on, so a route that may cross a whole sea is found once; a drive
    // still under way keeps its own.
    if (!world.has(vehicle, VehicleDrive)) {
      if (world.has(vehicle, VehicleRoute)) world.mut(vehicle, VehicleRoute).nodes = route;
      else world.add(vehicle, VehicleRoute, { nodes: route });
    }
    if (trader !== null) turnToVehicle(world, trader);
    return true;
  }
  if (!startVehicleDrive(world, ctx, terrain, vehicle, goal, orders)) {
    if (!silent) refuseMove(world, ctx, vehicle, 'noPath');
    return false;
  }
  const live = world.mut(vehicle, Vehicle);
  live.task = 'none';
  live.mooring = null; // a goto overrides a dock under way; the ship stays at sea on arrival
  return true;
}

/** The stop order (`p`): the drive ends on the node it is crossing, a goto, dock or attack held for
 *  boarding is dropped and its riders still outside are no longer asked in, a dock under way forgets its
 *  shore, and the task reads `interrupted`. */
export function stopVehicle(world: World, command: Extract<Command, { kind: 'stopVehicle' }>): void {
  const e = command.vehicle;
  const state = world.tryGet(e, Vehicle);
  if (state === undefined) return;
  recordAiOrder(world, e);
  supersedeVehicleOrders(world, e);
  const held = state.heldGoal !== null || state.task === 'waitsForHuman';
  dropAttack(world, e);
  const drive = world.tryGet(e, VehicleDrive);
  if (drive === undefined && !held) return;
  if (drive !== undefined) {
    cutRoute(world, e);
    if (drive.from === null) {
      endDrive(world, e);
      reanchorGuard(world, e);
    }
  }
  if (held) stopAskingCrewIn(world, state);
  dropHeldGoal(world, e);
  const live = world.mut(e, Vehicle);
  live.task = 'interrupted';
  if (!live.moored) live.mooring = null;
}
