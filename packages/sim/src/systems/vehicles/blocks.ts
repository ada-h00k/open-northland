import { hexDistanceBetween, type VehicleType } from '@open-northland/data';
import { Position, Vehicle } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockLanes, BlockOverlay } from '../../nav/block-overlay.js';
import { type HalfCellNode, hexDistance } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext } from '../context.js';
import {
  discOffsets,
  dynamicBlockOverlay,
  type VehicleDisc,
  vehicleAnchor,
  vehicleBlockedCells,
  vehicleDisc,
} from '../footprint/index.js';
import { landVehicleFits, vehicleClearance, vehicleStandable } from '../footprint/vehicle-clearance.js';
import { vehicleTraversal } from '../readviews/vehicles.js';

/** Which nodes a vehicle's size passes: the test, and the live lane of the nodes the plain free-size
 *  class test closes, which a route search reads as an array instead of calling the test. `squeezes`
 *  says the test may still pass a node of that lane ({@link landVehicleFits}). */
interface SizePasses {
  readonly fits: (node: NodeId) => boolean;
  readonly below: Uint8Array;
  readonly squeezes: boolean;
}

/** Whether `type` may pass a node by its size: a ship by the water's free-size class, a land vehicle by
 *  {@link landVehicleFits}. */
export function vehiclePasses(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  type: VehicleType,
): SizePasses {
  if (vehicleTraversal(type) === 'land') {
    return {
      fits: landVehicleFits(world, ctx, terrain, type.logicSize),
      below: vehicleClearance(world, ctx, terrain).belowLane(type.logicSize),
      squeezes: true,
    };
  }
  return standablePasses(world, ctx, terrain, type.logicSize);
}

function standablePasses(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  logicSize: number,
): SizePasses {
  return {
    fits: vehicleStandable(world, ctx, terrain, logicSize),
    below: vehicleClearance(world, ctx, terrain).belowLane(logicSize),
    squeezes: false,
  };
}

/**
 * The walk-block a vehicle routes under: ground blockers, nodes its size does not pass
 * ({@link vehiclePasses}), and every other vehicle's standing cells. Its own cells are exempt so a
 * catapult can step through its own ring, but never where another vehicle's disc covers them too, or
 * one vehicle would creep onto another. A vehicle already standing in another's disc may still leave
 * it over nodes no nearer that vehicle's anchor.
 */
export function vehicleWalkBlocks(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
): BlockOverlay {
  return blocksUnder(world, ctx, terrain, vehicle, vehiclePasses(world, ctx, terrain, type), 'transit');
}

/**
 * The walk-block a vehicle's stopping place is chosen under: {@link vehicleWalkBlocks} with the plain
 * free-size class, so a vehicle never parks in a gap it may only pass, where its disc would seal the
 * lane for other vehicles. For goals, parking and firing spots; a route still runs under the walk-block.
 */
export function vehicleRestBlocks(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
): BlockOverlay {
  return blocksUnder(
    world,
    ctx,
    terrain,
    vehicle,
    standablePasses(world, ctx, terrain, type.logicSize),
    'rest',
  );
}

/** Another vehicle's disc that `vehicle`'s anchor stands in, and how far that anchor lies from its centre. */
interface OverlappedDisc {
  readonly hx: number;
  readonly hy: number;
  readonly radius: number;
  readonly from: number;
}

const NO_DISCS: readonly OverlappedDisc[] = [];

/** Whether `vehicle`'s anchor stands inside another vehicle's disc: more than its own disc covers it. */
export function standsInAnotherVehicle(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
): boolean {
  const anchor = vehicleAnchor(world, vehicle);
  if (anchor === null || !terrain.inBounds(anchor.hx, anchor.hy)) return false;
  return (vehicleBlockedCells(world, ctx, terrain).get(terrain.nodeAt(anchor.hx, anchor.hy)) ?? 0) > 1;
}

/** Whether a vehicle of `radius` standing on `centre` would share a cell with another vehicle's disc,
 *  given the cells its own disc covers now (`own`, or every one while it stands elsewhere). */
function sharesCell(
  terrain: TerrainGraph,
  cover: ReadonlyMap<NodeId, number>,
  centre: HalfCellNode,
  radius: number,
  own: (node: NodeId) => boolean,
): boolean {
  for (const offset of discOffsets(radius, centre.hy)) {
    const hx = centre.hx + offset.hx;
    const hy = centre.hy + offset.hy;
    if (!terrain.inBounds(hx, hy)) continue;
    const node = terrain.nodeAt(hx, hy);
    if ((cover.get(node) ?? 0) > (own(node) ? 1 : 0)) return true;
  }
  return false;
}

/** Whether `vehicle`'s disc shares a cell with another vehicle's disc: the two bodies touch. */
export function touchesAnotherVehicle(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
): boolean {
  const anchor = vehicleAnchor(world, vehicle);
  if (anchor === null) return false;
  return sharesCell(terrain, vehicleBlockedCells(world, ctx, terrain), anchor, type.logicSize, () => true);
}

/** Whether `vehicle` standing on a node would keep its disc clear of every other vehicle's disc. Read
 *  within one decision, like {@link vehicleClearance}. */
export function vehicleBodyClear(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
): (node: NodeId) => boolean {
  const cover = vehicleBlockedCells(world, ctx, terrain);
  const isOwn = discCellTest(terrain, vehicleDisc(world, ctx.content, vehicle));
  return (node) => !sharesCell(terrain, cover, nodeOf(terrain, node), type.logicSize, isOwn);
}

/** Whether a node is one of the cells `disc` covers, read off the disc without listing it. */
function discCellTest(terrain: TerrainGraph, disc: VehicleDisc | null): (node: NodeId) => boolean {
  if (disc === null) return () => false;
  const { hx, hy, radius } = disc;
  return (node) => hexDistanceBetween(terrain.xOf(node), terrain.yOf(node), hx, hy) <= radius;
}

/** The cells `disc` covers on the map. */
function discCells(terrain: TerrainGraph, disc: VehicleDisc | null): NodeId[] {
  const cells: NodeId[] = [];
  if (disc === null) return cells;
  for (const offset of discOffsets(disc.radius, disc.hy)) {
    const hx = disc.hx + offset.hx;
    const hy = disc.hy + offset.hy;
    if (terrain.inBounds(hx, hy)) cells.push(terrain.nodeAt(hx, hy));
  }
  return cells;
}

/** The other vehicles' discs `vehicle`'s anchor stands in. Walks every vehicle, but only for one already
 *  inside another's disc, which no drive of an equal or larger vehicle leads into. */
function overlappedDiscs(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
): readonly OverlappedDisc[] {
  const anchor = vehicleAnchor(world, vehicle);
  if (anchor === null || !standsInAnotherVehicle(world, ctx, terrain, vehicle)) return NO_DISCS;
  const types = contentIndex(ctx.content).vehicles;
  const discs: OverlappedDisc[] = [];
  for (const other of world.query(Vehicle, Position)) {
    if (other === vehicle) continue;
    const centre = vehicleAnchor(world, other);
    const type = types.get(world.get(other, Vehicle).vehicleType);
    if (centre === null || type === undefined) continue;
    const from = hexDistance(anchor, centre);
    if (from <= type.logicSize) discs.push({ hx: centre.hx, hy: centre.hy, radius: type.logicSize, from });
  }
  return discs;
}

/** `rest` judges a place to stop, `transit` a node to pass, which may also lead out of a disc the
 *  vehicle already stands in. */
type BlockUse = 'rest' | 'transit';

export const NO_VEHICLE_CELLS: ReadonlyMap<NodeId, number> = new Map();

/** {@link vehicleWalkBlocks} without the other vehicles' cells: what a route through them is found under
 *  (`route.ts`). */
export function vehicleGroundBlocks(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
): BlockOverlay {
  const passes = vehiclePasses(world, ctx, terrain, type);
  return blocksUnder(world, ctx, terrain, vehicle, passes, 'transit', undefined, NO_VEHICLE_CELLS);
}

export function blocksUnder(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  passes: SizePasses,
  use: BlockUse,
  answers?: Map<NodeId, boolean>,
  vehicles: ReadonlyMap<NodeId, number> = vehicleBlockedCells(world, ctx, terrain),
): BlockOverlay {
  const ground = dynamicBlockOverlay(world, ctx, terrain);
  const { fits, below } = passes;
  const ownDisc = vehicleDisc(world, ctx.content, vehicle);
  const own = discCellTest(terrain, ownDisc);
  const overlapped = use === 'transit' ? overlappedDiscs(world, ctx, terrain, vehicle) : NO_DISCS;
  const coveredByOthers = (node: NodeId): boolean => {
    // Below zero over the vehicle's own cells when `vehicles` leaves every vehicle out.
    const others = (vehicles.get(node) ?? 0) - (own(node) ? 1 : 0);
    if (others <= 0) return false;
    let leaving = 0;
    for (const disc of overlapped) {
      const dist = hexDistanceBetween(terrain.xOf(node), terrain.yOf(node), disc.hx, disc.hy);
      if (dist > disc.radius) continue;
      if (dist < disc.from) return true;
      leaving++;
    }
    return leaving < others;
  };
  const has = (node: NodeId): boolean => {
    const held = answers?.get(node);
    if (held !== undefined) return held;
    const answer = ground.has(node) || !fits(node) || coveredByOthers(node);
    answers?.set(node, answer);
    return answer;
  };
  const size = ground.size + vehicles.size + 1; // never empty: the clearance term is not a set
  // The same membership as lanes: the ground, the size test's closed nodes, and the cells another
  // vehicle covers, the only nodes `coveredByOthers` can close. Copied once per world version.
  let laneVersion = -1;
  let lanes: BlockLanes | undefined;
  const blockLanes = (): BlockLanes | undefined => {
    if (lanes !== undefined && laneVersion === world.mutationVersion) return lanes;
    const groundLanes = ground.blockLanes?.();
    if (groundLanes === undefined || groundLanes.extra !== undefined || groundLanes.players !== undefined) {
      return undefined;
    }
    const covers = vehicles.size > 0 || overlapped.length > 0;
    if (passes.squeezes) {
      // A squeeze and another vehicle's cover are tested per node, where the plain class test fails or
      // a vehicle's cells lie; every other node is open or the ground's.
      let unsure = below;
      if (covers) {
        unsure = new Uint8Array(below);
        for (const node of vehicles.keys()) unsure[node] = 1;
        for (const node of discCells(terrain, ownDisc)) unsure[node] = 1;
      }
      lanes = { bytes: groundLanes.bytes, extra: undefined, players: undefined, hostile: 0, unsure };
    } else {
      let extra = groundLanes.bytes;
      if (covers) {
        extra = new Uint8Array(groundLanes.bytes);
        for (const node of vehicles.keys()) if (coveredByOthers(node)) extra[node] = 1;
        for (const node of discCells(terrain, ownDisc)) if (coveredByOthers(node)) extra[node] = 1;
      }
      lanes = { bytes: below, extra, players: undefined, hostile: 0 };
    }
    laneVersion = world.mutationVersion;
    return lanes;
  };
  return { has, size, blockLanes };
}

/** Whether a vehicle other than `vehicle` covers `node` with its disc, which the walk-block's exemption
 *  of a vehicle's own cells hides where both discs meet. */
export function otherVehicleCovers(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  node: NodeId,
): boolean {
  const cover = vehicleBlockedCells(world, ctx, terrain).get(node) ?? 0;
  if (cover === 0) return false;
  return cover > (discCellTest(terrain, vehicleDisc(world, ctx.content, vehicle))(node) ? 1 : 0);
}

export function nodeOf(terrain: TerrainGraph, node: NodeId): HalfCellNode {
  const { x, y } = terrain.coordsOf(node);
  return { hx: x, hy: y };
}
