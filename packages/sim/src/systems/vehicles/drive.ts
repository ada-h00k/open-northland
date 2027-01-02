import { Owner, Vehicle, VehicleDrive, VehicleMarchRoute, VehicleRoute } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../nav/halfcell.js';
import { joinCorridor } from '../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext, SystemContext } from '../context.js';
import { vehicleAnchor } from '../footprint/index.js';
import { vehicleStandable } from '../footprint/vehicle-clearance.js';
import { isShipVehicle, vehicleTraversal } from '../readviews/vehicles.js';
import { nodeOf, otherVehicleCovers, vehicleWalkBlocks } from './blocks.js';
import { restingHelm, SHIP_TRAIL_NODES } from './helm.js';
import type { VehicleOrderRoutes } from './order-routes.js';
import { drivenNodes, freeGoal, vehicleRouteTo } from './route.js';

/** A column step's length in map points, the longest step a route takes: the most a route's first node
 *  lies from where it leaves. */
const LONGEST_STEP_POINTS = 2;

export function refuseMove(
  world: World,
  ctx: SystemContext,
  vehicle: Entity,
  reason: 'noCommander' | 'noPath' | 'noAnimal',
): void {
  ctx.events.emit({
    kind: 'vehicleMoveRefused',
    entity: vehicle,
    player: world.tryGet(vehicle, Owner)?.player ?? null,
    reason,
  });
}

/**
 * Drive `vehicle` to `goal`, an already snapped node: the route is found now ({@link vehicleRouteTo})
 * and the drive starts its first leg on the next movement pass. False when no route exists. A drive
 * already under way is replaced.
 */
export function startVehicleDrive(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: NodeId,
  orders?: VehicleOrderRoutes,
): boolean {
  const route = vehicleRouteTo(world, ctx, terrain, vehicle, goal, orders);
  if (route === null) return false;
  castOff(world, vehicle);
  deliverRoute(world, ctx, vehicle, nodeOf(terrain, goal), route);
  return true;
}

/** A route this many nodes longer than the straight run to its goal is a detour worth weighing against
 *  the other goals; a shorter one is driven without looking further. */
const DIRECT_ROUTE_SLACK_NODES = 4;

/**
 * Drive `vehicle` to whichever of `goals`, snapped nodes listed nearest first, has the shortest route: the
 * first whose route runs about straight, else the shortest of them all, so a goal near as the crow flies
 * but a long way around obstacles loses to one a little farther in the open. False when none has a route.
 */
export function startVehicleDriveToNearest(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goals: readonly NodeId[],
): boolean {
  const anchor = vehicleAnchor(world, vehicle);
  if (anchor === null) return false;
  let best: { readonly goal: NodeId; readonly route: HalfCellNode[] } | null = null;
  for (const goal of goals) {
    const route = vehicleRouteTo(world, ctx, terrain, vehicle, goal);
    if (route === null) continue;
    if (best === null || route.length < best.route.length) best = { goal, route };
    const straight = hexDistance(anchor, nodeOf(terrain, goal));
    if (route.length <= straight + DIRECT_ROUTE_SLACK_NODES) break;
  }
  if (best === null) return false;
  castOff(world, vehicle);
  deliverRoute(world, ctx, vehicle, nodeOf(terrain, best.goal), best.route);
  return true;
}

/** Casting off: a walk that starts clears the moored flag (original behavior), and a goal held for
 *  boarding is consumed by the drive that replaces it. */
function castOff(world: World, vehicle: Entity): void {
  const state = world.get(vehicle, Vehicle);
  if (!state.moored && state.heldGoal === null && state.heldDock === null) return;
  const live = world.mut(vehicle, Vehicle);
  live.moored = false;
  live.heldGoal = null;
  live.heldDock = null;
}

/** Hand `vehicle` `route` to `goal`: a drive starts, or one under way finishes its leg, a ship keeping
 *  its way, and follows the new route beyond it. */
function deliverRoute(
  world: World,
  ctx: ContentContext,
  vehicle: Entity,
  goal: HalfCellNode,
  route: readonly HalfCellNode[],
): void {
  const state = world.get(vehicle, Vehicle);
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  const sails = type !== undefined && isShipVehicle(type);
  const trail = sails ? shipTrail(world, vehicle) : [];
  const nodes = sails ? [...trail, ...route] : route;
  const drive = world.tryMut(vehicle, VehicleDrive);
  if (drive === undefined) {
    world.add(vehicle, VehicleDrive, {
      goal,
      step: trail.length,
      from: null,
      progress: 0,
      increment: 0,
      helm: sails ? restingHelm(state.heading) : null,
    });
  } else {
    drive.goal = goal;
    drive.step = trail.length;
    drive.chaseLost = undefined;
    if (drive.helm !== null) {
      // Both speak of a ship met on the old track.
      drive.helm.holdsAt = null;
      drive.helm.waited = 0;
    }
  }
  const held = world.tryGet(vehicle, VehicleRoute);
  if (held === undefined) world.add(vehicle, VehicleRoute, { nodes });
  else if (held.nodes !== nodes) world.mut(vehicle, VehicleRoute).nodes = nodes; // a held route drives on as is
}

/** The last nodes a ship passed, the one it stands on or enters last: where a new route joins its track. */
function shipTrail(world: World, ship: Entity): readonly HalfCellNode[] {
  const drive = world.tryGet(ship, VehicleDrive);
  const passed =
    drive === undefined
      ? []
      : (world.tryGet(ship, VehicleRoute)?.nodes ?? []).slice(
          Math.max(0, drive.step - SHIP_TRAIL_NODES),
          drive.step,
        );
  if (passed.length > 0) return passed;
  const anchor = vehicleAnchor(world, ship);
  return anchor === null ? [] : [anchor];
}

/**
 * Start the drive to `aimed` a held goto found its route for when the crew was asked in: the vehicle has
 * stood still since, so the route still leads from its node, and a node that closed meanwhile re-routes
 * at step time. A goal another vehicle took meanwhile moves beside it ({@link freeGoal}). Without such a
 * route, ending at the goal and leaving from beside the vehicle, the route is found now. False when none
 * exists.
 */
export function startHeldDrive(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  aimed: NodeId,
): boolean {
  const goal = freeGoal(world, ctx, terrain, vehicle, aimed);
  const held = world.tryGet(vehicle, VehicleRoute)?.nodes;
  const anchor = vehicleAnchor(world, vehicle);
  const first = held?.[0];
  const last = held?.at(-1);
  const fits =
    held !== undefined &&
    !world.has(vehicle, VehicleDrive) &&
    anchor !== null &&
    first !== undefined &&
    last !== undefined &&
    terrain.nodeAtClamped(last.hx, last.hy) === goal &&
    hexDistance(anchor, first) <= LONGEST_STEP_POINTS;
  if (!fits) return startVehicleDrive(world, ctx, terrain, vehicle, goal);
  castOff(world, vehicle);
  deliverRoute(world, ctx, vehicle, nodeOf(terrain, goal), held);
  return true;
}

/** End `vehicle`'s drive, its route with it. */
export function endDrive(world: World, vehicle: Entity): void {
  world.remove(vehicle, VehicleDrive);
  world.remove(vehicle, VehicleRoute);
}

/** Cut a drive's route after the leg under way. False when no drive stands. */
export function cutRoute(world: World, vehicle: Entity): boolean {
  if (!world.has(vehicle, VehicleDrive)) return false;
  if (routeAhead(world, vehicle) > 0) {
    const { step } = world.get(vehicle, VehicleDrive);
    const route = world.mut(vehicle, VehicleRoute);
    route.nodes = route.nodes.slice(0, step);
  }
  return true;
}

/**
 * {@link cutRoute} for a fight, keeping a march's route to rejoin: the drive ends after the leg under way,
 * or, where that leg ends on a node the vehicle may only pass or in another vehicle's cells, after the
 * first node ahead it may stand on. Cut in such a gap, the drive's end would start a drive out of it
 * (`settleOutOfGap` in `movement.ts`) that the next pass's cut ends again, and the vehicle would stand
 * there for good. False when no drive stands.
 */
export function cutRouteAtRest(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
): boolean {
  const drive = world.tryGet(vehicle, VehicleDrive);
  if (drive === undefined) return false;
  const route = world.tryGet(vehicle, VehicleRoute)?.nodes ?? [];
  const ahead = route.length - drive.step;
  if (ahead <= 0) return true;
  const kept = legsToRest(world, ctx, terrain, vehicle, route, drive.step);
  if (kept >= ahead) return true;
  keepMarchRoute(world, vehicle);
  world.mut(vehicle, VehicleRoute).nodes = route.slice(drive.step, drive.step + kept);
  world.mut(vehicle, VehicleDrive).step = 0;
  return true;
}

/** How many nodes of `route` from `step` a land vehicle still enters to stand where it may rest: none
 *  where it may rest on the node it is on, or where no node ahead lets it. */
function legsToRest(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  route: readonly HalfCellNode[],
  step: number,
): number {
  const type = contentIndex(ctx.content).vehicles.get(world.get(vehicle, Vehicle).vehicleType);
  const anchor = vehicleAnchor(world, vehicle);
  if (type === undefined || anchor === null || vehicleTraversal(type) !== 'land') return 0;
  const standable = vehicleStandable(world, ctx, terrain, type.logicSize);
  const rests = (at: HalfCellNode): boolean => {
    const node = terrain.nodeAtClamped(at.hx, at.hy);
    return standable(node) && !otherVehicleCovers(world, ctx, terrain, vehicle, node);
  };
  if (rests(anchor)) return 0;
  for (let i = step; i < route.length; i++) {
    const at = route[i];
    if (at !== undefined && rests(at)) return i + 1 - step;
  }
  return 0;
}

/** How far (Manhattan half-cell nodes) a march may stand from its kept route and still rejoin it.
 *  Authored: past a chase within a catapult's range band, far under a route across a continent. */
const MARCH_REJOIN_HOP_NODES = 48;

/** Keep the rest of `vehicle`'s march route when a fight is about to cut it: only a drive to the march's
 *  own goal is the march's, a chase is not. */
export function keepMarchRoute(world: World, vehicle: Entity): void {
  const { march } = world.get(vehicle, Vehicle);
  const drive = world.tryGet(vehicle, VehicleDrive);
  const route = world.tryGet(vehicle, VehicleRoute);
  if (march === null || drive === undefined || route === undefined) return;
  if (drive.goal.hx !== march.goal.hx || drive.goal.hy !== march.goal.hy) return;
  if (drive.step >= route.nodes.length) return;
  // A route a fight already cut short no longer leads to the goal: the rest it kept then stands.
  const end = route.nodes[route.nodes.length - 1];
  if (end === undefined || end.hx !== march.goal.hx || end.hy !== march.goal.hy) return;
  // Copied nodes: the cut drive keeps the same ones, and a save holds no object twice.
  const nodes = route.nodes.slice(drive.step).map(({ hx, hy }) => ({ hx, hy }));
  const kept = { goal: { hx: march.goal.hx, hy: march.goal.hy }, nodes };
  if (world.has(vehicle, VehicleMarchRoute)) {
    const live = world.mut(vehicle, VehicleMarchRoute);
    live.goal = kept.goal;
    live.nodes = kept.nodes;
  } else world.add(vehicle, VehicleMarchRoute, kept);
}

/**
 * Drive `vehicle` back onto the march route to `goal` a fight cut short: a short hop onto the kept
 * route near where it stands, then the kept rest of the way (`joinCorridor`, which also bounds the hop
 * and cuts any loop). False with no kept route to `goal` or no short way onto it, which leaves a full
 * route to the caller; the kept route is used once.
 */
export function rejoinMarch(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: HalfCellNode,
): boolean {
  const kept = world.tryGet(vehicle, VehicleMarchRoute);
  if (kept === undefined) return false;
  world.remove(vehicle, VehicleMarchRoute);
  const type = contentIndex(ctx.content).vehicles.get(world.get(vehicle, Vehicle).vehicleType);
  const anchor = vehicleAnchor(world, vehicle);
  if (type === undefined || anchor === null || kept.goal.hx !== goal.hx || kept.goal.hy !== goal.hy) {
    return false;
  }
  const joined = joinCorridor(
    terrain,
    kept.nodes.map(({ hx, hy }) => terrain.nodeAtClamped(hx, hy)),
    terrain.nodeAtClamped(anchor.hx, anchor.hy),
    terrain.nodeAtClamped(goal.hx, goal.hy),
    vehicleWalkBlocks(world, ctx, terrain, vehicle, type),
    { explored: 0 },
    MARCH_REJOIN_HOP_NODES,
    vehicleTraversal(type),
  );
  if (joined === null) return false;
  deliverRoute(world, ctx, vehicle, { hx: goal.hx, hy: goal.hy }, drivenNodes(terrain, joined));
  return true;
}

/** The nodes a drive still has to enter. */
export function routeAhead(world: World, vehicle: Entity): number {
  const nodes = world.tryGet(vehicle, VehicleRoute)?.nodes.length ?? 0;
  return Math.max(0, nodes - (world.tryGet(vehicle, VehicleDrive)?.step ?? 0));
}

/** Wherever a drive ends, arrived, stopped or given up, is the new guard position a holding or
 *  defending siege vehicle scans around, unless the drive was its own chase, which must not walk the
 *  guard along with it: one still holding its target here, one that lost it by the drive's `chaseLost`. */
export function reanchorGuard(world: World, e: Entity): void {
  const state = world.get(e, Vehicle);
  const anchor = vehicleAnchor(world, e);
  if (anchor === null || state.attack !== null) return;
  if (state.guard !== null && state.guard.hx === anchor.hx && state.guard.hy === anchor.hy) return;
  world.mut(e, Vehicle).guard = anchor;
}
