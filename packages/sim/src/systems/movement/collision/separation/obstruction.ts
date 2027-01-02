import {
  Engagement,
  EVERY_PLAYER,
  isHeldFast,
  MoveGoal,
  Obstructed,
  PathRequest,
  Position,
  WalkFacing,
} from '../../../../components/index.js';
import { type Fixed, fx, ULP } from '../../../../core/fixed.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { nodeOfPosition } from '../../../../nav/halfcell.js';
import { nearestUnblockedNode } from '../../../../nav/nearest.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { HALF_ROW, worldDistance } from '../../../../nav/world-metric.js';
import type { SystemContext } from '../../../context.js';
import { buildingDoorwayNodes, dynamicBlockOverlay } from '../../../footprint/index.js';
import { clearNavState, dropPath, isTravelling, onNodeCentre, restartLeg } from '../../nav-state.js';
import { grindStartCell } from '../../route-start.js';
import { SLOWEST_PACE_PER_TICK } from '../../system.js';
import { ColliderWalkBlocks, standingPostGrid, unitWalkBlocks } from '../standing-posts.js';

/** Consecutive low-progress ticks before a walker asks for a route around the blockers. */
export const OBSTRUCTED_REROUTE_TICKS = 4;

/** Low-progress windows without reaching the goal before a walker stands down entirely. */
export const OBSTRUCTED_MAX_REROUTES = 4;

/** Baseline progress threshold; slow captured step costs lower it further. */
export const OBSTRUCTED_PROGRESS_FLOOR: Fixed = fx.div(SLOWEST_PACE_PER_TICK, fx.fromInt(3));

/** End the current grind window while preserving a non-zero reroute tally for this walk. */
export function clearGrind(world: World, entity: Entity): void {
  const obstruction = world.tryMut(entity, Obstructed);
  if (obstruction === undefined) return;
  if (obstruction.reroutes === 0 || obstruction.wedged === true) {
    world.remove(entity, Obstructed);
    return;
  }
  restartWindow(world, entity, obstruction);
}

/** Begin a fresh window where `entity` stands. A window that ended without a reroute is progress, so the
 *  walker asks at its next stall rather than waiting out a hold. */
function restartWindow(
  world: World,
  entity: Entity,
  obstruction: { ticks: number; hold: number; x: Fixed; y: Fixed },
): void {
  const position = world.get(entity, Position);
  obstruction.ticks = 0;
  obstruction.hold = 0;
  obstruction.x = position.x;
  obstruction.y = position.y;
}

/**
 * Maintain a firm mover's grind window after collision resolution; soft movers never grind. In its own
 * calm zone (`ghost`), without a post or firm mover in reach (`firmNear`), turning on a started leg
 * (`legCost`, PathFollow's), or held in place, it clears the window. Otherwise each low-progress window asks
 * for a route around the blockers unless a hold is still being waited out, and a bounded run of windows drops
 * the whole navigation goal: the walker rests beside them, one in a fight strikes from where it is.
 */
export function updateObstruction(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  entity: Entity,
  legCost: number,
  ghost: boolean,
  firmNear: boolean,
): void {
  if (ghost || !firmNear || (legCost > 0 && isTurning(world, entity)) || isHeldFast(world, entity)) {
    clearGrind(world, entity);
    return;
  }

  const position = world.get(entity, Position);
  const obstruction =
    world.tryMut(entity, Obstructed) ??
    world.add(entity, Obstructed, {
      ticks: 0,
      reroutes: 0,
      hold: 0,
      x: position.x,
      y: position.y,
    });
  if (obstruction.wedged === true) {
    // He walks again, on a tally of his own.
    obstruction.wedged = undefined;
    obstruction.reroutes = 0;
    restartWindow(world, entity, obstruction);
  }
  obstruction.ticks += 1;
  const sinceAnchor = worldDistance(obstruction.x, obstruction.y, position.x, position.y);
  const pacedFloor = legCost > 0 ? fx.div(HALF_ROW, fx.fromInt(legCost * 3)) : OBSTRUCTED_PROGRESS_FLOOR;
  const floor =
    pacedFloor < ULP ? ULP : pacedFloor < OBSTRUCTED_PROGRESS_FLOOR ? pacedFloor : OBSTRUCTED_PROGRESS_FLOOR;
  if (sinceAnchor >= fx.mul(floor, fx.fromInt(obstruction.ticks))) {
    restartWindow(world, entity, obstruction);
    return;
  }
  if (obstruction.ticks < OBSTRUCTED_REROUTE_TICKS) return;

  if (obstruction.reroutes >= OBSTRUCTED_MAX_REROUTES) {
    const given = world.tryGet(entity, MoveGoal)?.cell;
    clearNavState(world, entity);
    if (world.has(entity, Engagement)) {
      obstruction.wedged = true;
      return;
    }
    world.remove(entity, Obstructed);
    restNearby(world, ctx, terrain, entity, position, given);
    return;
  }
  if (obstruction.hold > 0) {
    obstruction.hold -= 1;
    restartLeg(world, entity);
  } else {
    requestGrindReroute(world, ctx, terrain, entity, position);
  }
  obstruction.ticks = 0;
  obstruction.x = position.x;
  obstruction.y = position.y;
  obstruction.reroutes += 1;
}

/** Whether the grind of `entity`, which walks nowhere, still counts: it is wedged in a fight. */
export function staysWedged(world: World, entity: Entity): boolean {
  return world.tryGet(entity, Obstructed)?.wedged === true && world.has(entity, Engagement);
}

/** Send a walker wedged in a fight that is over out of between two nodes, unless it already goes somewhere. */
export function stepOutOfWedge(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  entity: Entity,
): void {
  if (world.tryGet(entity, Obstructed)?.wedged !== true) return;
  if (isTravelling(world, entity) || onNodeCentre(world, entity)) return;
  restNearby(world, ctx, terrain, entity, world.get(entity, Position));
}

function isTurning(world: World, entity: Entity): boolean {
  const facing = world.tryGet(entity, WalkFacing);
  return facing !== undefined && facing.direction !== facing.target;
}

/** Let a walker that gave its walk up rest on the centre of the node it stands on when that is free, else on
 *  the free node nearest it, so it rests neither between two nodes nor on another body's. It is not sent
 *  again to `given`, the node it gave up on. */
function restNearby(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  entity: Entity,
  position: { x: Fixed; y: Fixed },
  given?: NodeId,
): void {
  const { hx, hy } = nodeOfPosition(position.x, position.y);
  if (!terrain.inBounds(hx, hy)) return;
  const here = terrain.nodeAt(hx, hy);
  const walls = dynamicBlockOverlay(world, ctx, terrain);
  const doorways = buildingDoorwayNodes(world, ctx, terrain);
  const free =
    terrain.isWalkable(here) &&
    !walls.has(here) &&
    !doorways.has(here) &&
    !standsAnother(world, ctx, terrain, entity, hx, hy);
  if (free && here !== given) {
    if (!onNodeCentre(world, entity)) world.add(entity, MoveGoal, { cell: here });
    return;
  }
  const occupied = new ColliderWalkBlocks(walls, unitWalkBlocks(world, ctx.content, terrain), EVERY_PLAYER);
  const rest = nearestUnblockedNode(terrain, here, occupied, {
    walls,
    avoid: doorways,
    sealedFallback: true,
  });
  if (rest !== null && rest !== given) world.add(entity, MoveGoal, { cell: rest });
}

/** Whether a body other than `entity`, which may already count as a post itself, stands on node `(hx, hy)`. */
function standsAnother(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  entity: Entity,
  hx: number,
  hy: number,
): boolean {
  const bodies: Entity[] = [];
  standingPostGrid(world, ctx.content, terrain).collect(hx, hy, bodies, 0);
  return bodies.some((body) => body !== entity);
}

/**
 * Ask for a route from where `entity` stands to its goal beside the live route; routing keeps the live one
 * when the answer matches it. A walk without a goal has nothing to re-plan and ends beside the blockers.
 */
function requestGrindReroute(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  entity: Entity,
  position: { x: Fixed; y: Fixed },
): void {
  const goal = world.tryGet(entity, MoveGoal)?.cell;
  if (goal === undefined) {
    dropPath(world, entity);
    restNearby(world, ctx, terrain, entity, position);
    return;
  }
  if (world.has(entity, PathRequest)) return;
  const start = grindStartCell(world, terrain, entity, position.x, position.y, 'land');
  world.add(entity, PathRequest, { start, goal, failed: false, grind: true });
}
