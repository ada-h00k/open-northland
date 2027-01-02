import type { VehicleType } from '@open-northland/data';
import { Owner, Position, Vehicle, VehicleDrive, vehicleCommander } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { bearingOfPoint } from '../../nav/compass.js';
import { type HalfCellNode, hexagonRing, hexDistance } from '../../nav/halfcell.js';
import {
  findPath,
  findPathUntil,
  RACE_SLICE_EXPLORED,
  straightenColumnSteps,
} from '../../nav/pathfinding/index.js';
import { ringSearch } from '../../nav/ring-search.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext, SystemContext } from '../context.js';
import { buildingDoorwayNodes, vehicleAnchor, vehicleFootprintNodes } from '../footprint/index.js';
import { vehicleTraversal } from '../readviews/vehicles.js';
import {
  blocksUnder,
  NO_VEHICLE_CELLS,
  nodeOf,
  otherVehicleCovers,
  standsInAnotherVehicle,
  vehiclePasses,
  vehicleRestBlocks,
  vehicleWalkBlocks,
} from './blocks.js';
import { dockRing } from './dock-ring.js';
import { SHIP_COURSE_LEGS } from './helm.js';
import type { VehicleOrderRoutes } from './order-routes.js';
import { nearHulls, pastLyingHulls } from './resting-hulls.js';
import { comeAbout, straightenCourse } from './sea-course.js';
import { NO_REGION, seaRegions } from './sea-regions.js';
import { seaRoutePastVehicles } from './sea-route-memo.js';

/** How far around a clicked target the goto looks for a node the vehicle may stand on, in hexagon rings. */
export const VEHICLE_TARGET_SNAP_RADIUS = 9;

/** The continent key a vehicle's goto compares: the anchor's static component, a land or a water
 *  label alike. -1 on a node no mover enters. */
function continentOf(terrain: TerrainGraph, node: NodeId): number {
  return terrain.componentOf(node);
}

/**
 * Snap a clicked target to the node the vehicle may stand on: the target itself, else the first node in
 * hexagon-ring order out to `radius` ({@link VEHICLE_TARGET_SNAP_RADIUS} by default) that is on the map,
 * open under the vehicle's rest block ({@link vehicleRestBlocks}), on the vehicle's continent and not
 * `exclude`d. Null when nothing qualifies.
 */
export function snapVehicleTarget(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  target: HalfCellNode,
  options: { readonly radius?: number; readonly exclude?: (node: NodeId) => boolean } = {},
): NodeId | null {
  const state = world.tryGet(vehicle, Vehicle);
  const anchor = vehicleAnchor(world, vehicle);
  if (state === undefined || anchor === null || !terrain.inBounds(anchor.hx, anchor.hy)) return null;
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  if (type === undefined) return null;
  const continent = continentOf(terrain, terrain.nodeAt(anchor.hx, anchor.hy));
  if (continent < 0) return null;
  const blocked = vehicleRestBlocks(world, ctx, terrain, vehicle, type);
  const radius = options.radius ?? VEHICLE_TARGET_SNAP_RADIUS;
  for (let r = 0; r <= radius; r++) {
    for (const { point } of hexagonRing(target, r)) {
      if (!terrain.inBounds(point.hx, point.hy)) continue;
      const node = terrain.nodeAt(point.hx, point.hy);
      if (continentOf(terrain, node) !== continent || blocked.has(node)) continue;
      if (options.exclude?.(node) === true) continue;
      return node;
    }
  }
  return null;
}

/** The most water nodes a ship looks through around its goal for one clear of the other ships' hulls: about
 *  two dozen nodes to every side in the open. */
const ANCHORAGE_SEARCH_CAP = 1800;

/** The node nearest `goal` by water whose water no other ship lies on or is bound for ({@link nearHulls}), so
 *  a fleet sent to one spot lies there hull by hull; `goal` itself where none is in reach. */
export function anchorageBy(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ship: Entity,
  type: VehicleType,
  goal: NodeId,
  orders: VehicleOrderRoutes | undefined,
): NodeId {
  const leaves = (other: Entity): boolean =>
    orders?.leaves(other, (to) => canLeaveFor(world, ctx, terrain, other, to)) ?? false;
  const crowded = nearHulls(world, ctx, terrain, ship, type, 'anchoring', leaves);
  if (!crowded(goal)) return goal;
  const { regionOf } = seaRegions(world, ctx, terrain, type.logicSize);
  const region = regionOf(goal);
  if (region === NO_REGION) return goal;
  const blocked = vehicleRestBlocks(world, ctx, terrain, ship, type);
  const probe = {
    traverse: (node: NodeId) => regionOf(node) === region,
    accept: (node: NodeId) => !blocked.has(node) && !crowded(node),
  };
  return ringSearch(terrain, goal, ANCHORAGE_SEARCH_CAP, probe, 'water') ?? goal;
}

/** Whether a goto sending `ship` to `target` would be taken: someone commands it and it can sail there. */
function canLeaveFor(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  ship: Entity,
  target: HalfCellNode,
): boolean {
  const state = world.get(ship, Vehicle);
  if (vehicleCommander(state) === null) return false;
  const anchor = vehicleAnchor(world, ship);
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  const goal = snapVehicleTarget(world, ctx, terrain, ship, target);
  if (anchor === null || type === undefined || goal === null) return false;
  return sailsTo(world, ctx, terrain, type, terrain.nodeAtClamped(anchor.hx, anchor.hy), goal);
}

/**
 * `goal`, or, when another vehicle has come to stand on it since it was chosen, the first node in ring
 * order around it this vehicle may stand on that is no house's doorway; `goal` itself when there is none. A
 * docking ship takes another node of its dock ring instead, once the other lies still ({@link otherBerth}).
 * Vehicles sent to one spot, such as
 * traders' carts at one house, would otherwise give up behind the no-path note as soon as the first one
 * arrives (this build's choice: the original's vehicles set no blocked bit to give up on).
 */
export function freeGoal(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: NodeId,
): NodeId {
  if (!otherVehicleCovers(world, ctx, terrain, vehicle, goal)) return goal;
  if (world.get(vehicle, Vehicle).task === 'docks')
    return otherBerth(world, ctx, terrain, vehicle, goal) ?? goal;
  const doors = buildingDoorwayNodes(world, ctx, terrain);
  const taken = (node: NodeId): boolean =>
    doors.has(node) || otherVehicleCovers(world, ctx, terrain, vehicle, node);
  return snapVehicleTarget(world, ctx, terrain, vehicle, nodeOf(terrain, goal), { exclude: taken }) ?? goal;
}

/** The node of its dock ring that a docking ship moors at instead of `taken`, on which another vehicle has
 *  come to lie: the farthest from it, clear of the hulls lying there where one is. Null when the ring has no
 *  other, or while the other vehicle is only passing. */
function otherBerth(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  ship: Entity,
  taken: NodeId,
): NodeId | null {
  const { mooring, vehicleType } = world.get(ship, Vehicle);
  const type = contentIndex(ctx.content).vehicles.get(vehicleType);
  const anchor = vehicleAnchor(world, ship);
  if (mooring === null || type === undefined || anchor === null) return null;
  if (!lyingVehicleCovers(world, ctx, terrain, ship, taken)) return null;
  const blocked = vehicleWalkBlocks(world, ctx, terrain, ship, type);
  const here = terrain.nodeAtClamped(anchor.hx, anchor.hy);
  const at = nodeOf(terrain, taken);
  const ring = dockRing(world, ctx, terrain, ship, type, anchor, blocked)(mooring);
  const farthest = (nodes: readonly NodeId[]): NodeId | null => {
    let best: NodeId | null = null;
    let most = 0;
    for (const node of nodes) {
      const away = hexDistance(nodeOf(terrain, node), at);
      if (node === here || away <= most) continue;
      best = node;
      most = away;
    }
    return best;
  };
  return farthest(ring.clear) ?? farthest(ring.crowded);
}

/** Whether a vehicle other than `vehicle` that stands still covers `node` with its disc. */
function lyingVehicleCovers(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  node: NodeId,
): boolean {
  for (const other of world.query(Vehicle, Position)) {
    if (other === vehicle || world.has(other, VehicleDrive)) continue;
    if (vehicleFootprintNodes(world, ctx.content, terrain, other).includes(node)) return true;
  }
  return false;
}

/**
 * The nodes a drive from the vehicle's anchor to `goal` would enter, the first next; null when no route
 * exists or another vehicle stands on `goal`. The route keeps out of other vehicles' cells where a way
 * around them exists and passes through them where none does: the original's parked vehicles set no
 * blocked bit, and going around is this build's preference, never a wall. The search that ignores
 * vehicles runs first, so an unreachable goal costs one search, and the one around them runs only when
 * that route enters another vehicle's cells. A ship's route is led round them on the spot ({@link ledRound}),
 * clear of the hulls lying there or else of their footprints.
 */
export function vehicleRouteTo(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: NodeId,
  orders?: VehicleOrderRoutes,
): HalfCellNode[] | null {
  const state = world.get(vehicle, Vehicle);
  const anchor = vehicleAnchor(world, vehicle);
  const type = contentIndex(ctx.content).vehicles.get(state.vehicleType);
  if (anchor === null || type === undefined) return null;
  const start = terrain.nodeAtClamped(anchor.hx, anchor.hy);
  // The synchronous search cannot change these blockers; keep its repeated node probes local.
  // One size test for both searches: a land vehicle's squeeze answers are held per test.
  const passes = vehiclePasses(world, ctx, terrain, type);
  const blocked = blocksUnder(world, ctx, terrain, vehicle, passes, 'transit', new Map<NodeId, boolean>());
  const traversal = vehicleTraversal(type);
  if (traversal === 'water' && start !== goal && !sailsTo(world, ctx, terrain, type, start, goal))
    return null;
  if (start !== goal && blocked.has(goal)) return null;
  const group = `${world.tryGet(vehicle, Owner)?.player ?? -1}:${traversal}:${type.logicSize}`;
  const open =
    traversal === 'water' ? pastLyingHulls(world, ctx, terrain, vehicle, blocked, start, goal) : blocked;
  const laid = (path: readonly NodeId[], over: BlockOverlay): HalfCellNode[] =>
    drivenNodes(terrain, traversal === 'water' ? sailedPath(world, terrain, vehicle, path, over) : path);
  const borrowed = orders?.borrow(terrain, group, open, start, goal, traversal) ?? null;
  if (borrowed !== null) return laid(borrowed, open);
  const pastVehicles = blocksUnder(
    world,
    ctx,
    terrain,
    vehicle,
    passes,
    'transit',
    undefined,
    NO_VEHICLE_CELLS,
  );
  // A ship clear of other vehicles reads only its water's classes, so its route is held across orders.
  const held =
    traversal === 'water' && type.logicSize > 0 && !standsInAnotherVehicle(world, ctx, terrain, vehicle);
  const blind = held
    ? seaRoutePastVehicles(world, ctx, terrain, type.logicSize, start, goal, pastVehicles)
    : findPath(terrain, start, goal, pastVehicles, undefined, traversal);
  if (blind === null) return null;
  // Only a route clear of other vehicles is offered: the group joins one under their cells.
  if (traversal === 'water') {
    for (const over of open === blocked ? [open] : [open, blocked]) {
      const led = ledRound(terrain, blind, over);
      if (led === null) continue;
      orders?.offer(group, led);
      return laid(led, over);
    }
    return laid(blind, pastVehicles);
  }
  const meetsVehicle = blind.some((node, i) => i > 0 && open.has(node));
  const around = meetsVehicle ? findPath(terrain, start, goal, open, undefined, traversal) : blind;
  if (around !== null) orders?.offer(group, around);
  return around === null ? laid(blind, pastVehicles) : laid(around, open);
}

/** The most nodes one detour of {@link ledRound} settles: a few dozen nodes round a hull, not another strait
 *  across the sea. */
const LED_ROUND_MAX_SETTLED = 4096;

/** Water path `path` with each stretch `over` closes replaced by the way round it, or null where one has
 *  none near by. */
function ledRound(
  terrain: TerrainGraph,
  path: readonly NodeId[],
  over: BlockOverlay,
): readonly NodeId[] | null {
  const led = path.slice(0, 1);
  for (let i = 1; i < path.length; i++) {
    const node = path[i] as NodeId;
    if (!over.has(node)) {
      led.push(node);
      continue;
    }
    while (i < path.length && over.has(path[i] as NodeId)) i++;
    const [from, to] = [led.at(-1), path[i]];
    if (from === undefined || to === undefined) return null;
    const round = findPathUntil(
      terrain,
      from,
      to,
      over,
      undefined,
      'water',
      RACE_SLICE_EXPLORED,
      false,
      LED_ROUND_MAX_SETTLED,
    );
    if (round === null || round === 'aborted') return null;
    led.push(...round.slice(1));
  }
  return led;
}

/** `path` as `ship` sails it over the water `blocked` leaves open: straight where it can, and coming about
 *  onto it when it leads well off the way the hull lies. */
function sailedPath(
  world: World,
  terrain: TerrainGraph,
  ship: Entity,
  path: readonly NodeId[],
  blocked: BlockOverlay,
): readonly NodeId[] {
  const water = { terrain, blocked };
  const [start, ...course] = straightenCourse(water, path);
  if (start === undefined) return path;
  const bearing =
    world.tryGet(ship, VehicleDrive)?.helm?.bearing ?? bearingOfPoint(world.get(ship, Vehicle).heading);
  const ahead = course.map((node) => nodeOf(terrain, node));
  const track = comeAbout(water, nodeOf(terrain, start), bearing, ahead, SHIP_COURSE_LEGS);
  return [start, ...track.map(({ hx, hy }) => terrain.nodeAtClamped(hx, hy))];
}

/** The nodes a drive along node `path` enters, the first next. Original behavior: every vehicle, a ship
 *  too, walks a column straight (`straightenColumnSteps`). */
export function drivenNodes(terrain: TerrainGraph, path: readonly NodeId[]): HalfCellNode[] {
  return straightenColumnSteps(terrain, path)
    .slice(1)
    .map((node) => nodeOf(terrain, node));
}

/** Whether `goal` lies in a part of the sea a ship of `type` on `start` can sail into: a lookup that
 *  refutes a goal past a strait too narrow for the hull before the search floods the whole sea. */
function sailsTo(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  type: VehicleType,
  start: NodeId,
  goal: NodeId,
): boolean {
  const regions = seaRegions(world, ctx, terrain, type.logicSize);
  return regions.regionsFrom(start).includes(regions.regionOf(goal));
}
