import { hexDistanceBetween, type VehicleType } from '@open-northland/data';
import { Position, Vehicle, VehicleDrive } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockLanes, BlockOverlay } from '../../nav/block-overlay.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext } from '../context.js';
import { vehicleAnchor } from '../footprint/index.js';
import { isShipVehicle } from '../readviews/vehicles.js';
import {
  ALONGSIDE_REACH,
  type HullPose,
  hullOnNode,
  nodeOfWater,
  touchesAlongside,
  waterX,
  waterY,
} from './hull.js';

// Where ships lie, or are bound to lie: the berths a new goal keeps clear of, and the hulls a route goes
// round. The original's ships lie and sail through each other (approximation: read off its missing
// blocked bit, `docs/formats/VEHICLES.md` "Movement").

/** Free water kept between two ships' footprint discs where they lie side by side. A drawn hull reaches
 *  about a node past its disc on either side, so this leaves about one free cell between the drawn
 *  ships. A project choice, tuned by eye; the original docks one ship per order. */
export const HULL_GAP_NODES = 4;

/**
 * Whether a ship of `type` lying on a node would come within {@link HULL_GAP_NODES} of another ship's
 * resting hull: one lying still where it lies, one sailing to dock at its dock node, and for a ship
 * `anchoring` at sea any other under way at its goal too, or at the goal it holds until its crew is aboard,
 * which one docking takes for passing. One that `leaves` is left out. Ships sent
 * to one place so lie apart instead of racing for one node, where both may give up behind the no-path note
 * or lie through each other. Walks the vehicles once per order.
 */
export function nearHulls(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  type: VehicleType,
  use: 'docking' | 'anchoring',
  leaves: (other: Entity) => boolean = () => false,
): (node: NodeId) => boolean {
  const types = contentIndex(ctx.content).vehicles;
  const hulls: { readonly hx: number; readonly hy: number; readonly reach: number }[] = [];
  for (const other of world.query(Vehicle, Position)) {
    const state = world.get(other, Vehicle);
    const otherType = types.get(state.vehicleType);
    if (other === vehicle || otherType === undefined || !isShipVehicle(otherType) || leaves(other)) continue;
    const drive = world.tryGet(other, VehicleDrive);
    const bound = use === 'anchoring' || state.task === 'docks';
    const held = use === 'anchoring' && state.task === 'waitsForHuman' ? state.heldGoal : null;
    const rest = drive === undefined ? (held ?? vehicleAnchor(world, other)) : bound ? drive.goal : null;
    if (rest === null) continue;
    hulls.push({ hx: rest.hx, hy: rest.hy, reach: otherType.logicSize + type.logicSize + HULL_GAP_NODES });
  }
  return (node) =>
    hulls.some(
      (hull) => hexDistanceBetween(terrain.xOf(node), terrain.yOf(node), hull.hx, hull.hy) <= hull.reach,
    );
}

/**
 * `blocked` with the water a hull passing alongside a ship lying still would touch closed too. A hull
 * round `start` or `goal` is left out: a ship lying against it could go nowhere, and one bound for a berth
 * beside it could never take it. Walks the vehicles once per route.
 */
export function pastLyingHulls(
  world: World,
  ctx: ContentContext,
  terrain: TerrainGraph,
  ship: Entity,
  blocked: BlockOverlay,
  start: NodeId,
  goal: NodeId,
): BlockOverlay {
  const types = contentIndex(ctx.content).vehicles;
  const closed = new Set<NodeId>();
  const at = (node: NodeId) => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) });
  const ends = [at(start), at(goal)];
  for (const other of world.query(Vehicle, Position)) {
    if (other === ship || world.has(other, VehicleDrive)) continue;
    const { vehicleType, heading } = world.get(other, Vehicle);
    const type = types.get(vehicleType);
    const anchor = vehicleAnchor(world, other);
    if (type === undefined || anchor === null || !isShipVehicle(type)) continue;
    const hull = hullOnNode(anchor, heading);
    if (ends.some((end) => touchesAlongside(waterX(end), waterY(end), hull))) continue;
    closeAlongside(terrain, hull, closed);
  }
  if (closed.size === 0) return blocked;
  let held: { readonly from: BlockLanes; readonly lanes: BlockLanes } | undefined;
  const blockLanes = (): BlockLanes | undefined => {
    const from = blocked.blockLanes?.();
    if (from === undefined) return undefined;
    if (held?.from === from) return held.lanes;
    const extra = from.extra === undefined ? new Uint8Array(terrain.nodeCount) : new Uint8Array(from.extra);
    for (const node of closed) extra[node] = 1;
    held = { from, lanes: { ...from, extra } };
    return held.lanes;
  };
  return {
    has: (node) => closed.has(node) || blocked.has(node),
    size: blocked.size + closed.size,
    blockLanes,
  };
}

/** Add the nodes a hull's middle may not pass without touching `hull`. */
function closeAlongside(terrain: TerrainGraph, hull: HullPose, closed: Set<NodeId>): void {
  const from = nodeOfWater(hull.x - ALONGSIDE_REACH, hull.y - ALONGSIDE_REACH);
  const to = nodeOfWater(hull.x + ALONGSIDE_REACH, hull.y + ALONGSIDE_REACH);
  for (let hy = from.hy; hy <= to.hy; hy++) {
    for (let hx = from.hx - 1; hx <= to.hx + 1; hx++) {
      if (!terrain.inBounds(hx, hy)) continue;
      if (touchesAlongside(waterX({ hx, hy }), waterY({ hx, hy }), hull)) closed.add(terrain.nodeAt(hx, hy));
    }
  }
}
