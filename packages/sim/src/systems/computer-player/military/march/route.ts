import { Vehicle } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance, nodeManhattan } from '../../../../nav/halfcell.js';
import { hasOpenSide, nearestUnblockedNode } from '../../../../nav/nearest.js';
import { findPath } from '../../../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { anchorNodeOf, towardNode, walkableLandOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { dynamicBlockOverlay, vehicleAnchor } from '../../../footprint/index.js';
import { vehicleTraversal } from '../../../readviews/vehicles.js';
import { vehicleWalkBlocks } from '../../../vehicles/blocks.js';
import { snapVehicleTarget } from '../../../vehicles/movement.js';
import { believedBuildings } from '../../knowledge/intel/index.js';
import { nodeOf } from './geometry.js';

// Where a wave gathers before it goes in. Every distance is an approximation: the original's army
// gathering is unobserved.

/** How far short of its objective (Manhattan half-cell nodes) the wave gathers: outside the enemy
 *  base around it. */
export const GATHER_STANDOFF_NODES = 40;

/** How far from the anchor of any building of the enemy town (hex) the wave gathers: past the band a town
 *  goes out at a raider in, the 29 hex of a house bow and a margin out from the walls, by more than the ring
 *  the wave stands in, so the town does not fall on its first men. */
export const GATHER_TOWN_CLEARANCE_HEX = 48;

/** The step of the straight line a wave takes when no path leads to its objective. */
const STRAIGHT_STEP_NODES = 12;

/**
 * The gathering point on the way from `start` to `objective`: the last node of the route before it comes
 * within {@link GATHER_STANDOFF_NODES} of the objective or {@link GATHER_TOWN_CLEARANCE_HEX} of one of
 * the enemy buildings `town`; null when `start` stands that near already, and the wave goes straight in. The
 * route is the lead catapult's own when it has one, so the catapults can stand there too, else a man's walk
 * around what blocks him to the open ground nearest `objective`, which lies under a remembered building's
 * body or in a gap it shuts in, else the nodes of `start`'s land along the straight line. One path search
 * per launch or retarget.
 */
export function gatheringPoint(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  start: NodeId,
  objective: NodeId,
  town: readonly HalfCellNode[],
  lead: Entity | null,
): HalfCellNode | null {
  const goal = nodeOf(terrain, objective);
  const tooNear = (node: HalfCellNode): boolean =>
    nodeManhattan(node, goal) <= GATHER_STANDOFF_NODES ||
    town.some((house) => hexDistance(node, house) <= GATHER_TOWN_CLEARANCE_HEX);
  const path =
    (lead === null ? null : catapultPath(world, ctx, terrain, lead, goal)) ??
    walkPath(world, ctx, terrain, start, objective) ??
    straightLine(terrain, nodeOf(terrain, start), goal);
  let last: HalfCellNode | null = null;
  for (const node of path) {
    if (tooNear(node)) return last;
    last = node;
  }
  return last;
}

/** The anchors of the enemy buildings the seat believes stand within {@link GATHER_TOWN_CLEARANCE_HEX} of
 *  `objective`: the town the wave goes in on, not a lone house on the way or at the seat's own door. Costs
 *  the enemies' buildings. */
export function enemyTownNodes(
  world: World,
  ctx: SystemContext,
  player: number,
  objective: HalfCellNode,
): HalfCellNode[] {
  return enemyHouseNodes(world, ctx, player).filter(
    (node) => hexDistance(node, objective) <= GATHER_TOWN_CLEARANCE_HEX,
  );
}

/** The anchors of every enemy building the seat believes stands. Costs the enemies' buildings. */
export function enemyHouseNodes(world: World, ctx: SystemContext, player: number): HalfCellNode[] {
  const { seen, remembered } = believedBuildings(world, ctx, player);
  const nodes: HalfCellNode[] = remembered.map(({ hx, hy }) => ({ hx, hy }));
  for (const e of seen) {
    const node = anchorNodeOf(world, e);
    if (node !== null) nodes.push(node);
  }
  return nodes;
}

function walkPath(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  start: NodeId,
  objective: NodeId,
): HalfCellNode[] | null {
  const blocks = dynamicBlockOverlay(world, ctx, terrain);
  const open = !blocks.has(objective) && hasOpenSide(terrain, objective, blocks);
  const stand = open ? objective : nearestUnblockedNode(terrain, objective, blocks);
  const path = stand === null ? null : findPath(terrain, start, stand, blocks);
  return path?.map((n) => nodeOf(terrain, n)) ?? null;
}

function catapultPath(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  vehicle: Entity,
  goal: HalfCellNode,
): HalfCellNode[] | null {
  const type = contentIndex(ctx.content).vehicles.get(world.get(vehicle, Vehicle).vehicleType);
  const anchor = vehicleAnchor(world, vehicle);
  if (type === undefined || anchor === null) return null;
  const snapped = snapVehicleTarget(world, ctx, terrain, vehicle, goal);
  if (snapped === null) return null;
  const blocks = vehicleWalkBlocks(world, ctx, terrain, vehicle, type);
  const from = terrain.nodeAtClamped(anchor.hx, anchor.hy);
  const path = findPath(terrain, from, snapped, blocks, undefined, vehicleTraversal(type));
  return path?.map((n) => nodeOf(terrain, n)) ?? null;
}

function straightLine(terrain: TerrainGraph, from: HalfCellNode, to: HalfCellNode): HalfCellNode[] {
  const land = walkableLandOf(terrain, from);
  const line = [from];
  let at = from;
  while (at.hx !== to.hx || at.hy !== to.hy) {
    at = towardNode(at, to, STRAIGHT_STEP_NODES);
    if (walkableLandOf(terrain, at) === land) line.push(at);
  }
  return line;
}
