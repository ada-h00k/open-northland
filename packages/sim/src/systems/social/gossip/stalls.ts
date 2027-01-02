import { footprintCellDx, hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  JobAssignment,
  MoveGoal,
  NeedOrder,
  Position,
  Settler,
  VisitRest,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import {
  type HalfCellNode,
  hexRingHx,
  hexRingHy,
  hexRingLength,
  nodeOfPosition,
} from '../../../nav/halfcell.js';
import { hasOpenSide } from '../../../nav/nearest.js';
import { walkLengthTo } from '../../../nav/range-search.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { houseFootprintOf } from '../../footprint/geometry.js';
import { buildingDoorwayNodes, dynamicBlockOverlay } from '../../footprint/index.js';
import { groundOutsideZone } from '../../forbidden-zone/index.js';
import { isTravelling, redirectRoute } from '../../movement/nav-state.js';
import { nearestStand, nodeBeside, standsBeside } from '../../rendezvous.js';
import { anotherSystemOwns } from '../../settlers/action-owner.js';
import { anyNeedPressing } from '../../settlers/drives/needs.js';
import { stationaryOwnedSettlers } from '../../settlers/planner/spacing.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { walkLengthsFrom } from '../../signposts/index.js';
import type { NodeBuckets } from '../../spatial/nodes.js';
import { entityNode } from '../../spatial/nodes.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { marketOf } from '../../stores/index.js';
import { houseBody, merchantPlace, walkToCounter } from './counters.js';

/** How long a merchant stands at one spot of his stalls before he strolls on to the next, the walk there
 *  included. Authored value, eight seconds. */
const STALL_STAND_TICKS = 8 * TICKS_PER_SECOND;

/** The half-cell nodes a merchant's customer comes up to before the merchant stands still for him, wherever on
 *  his way to his spot he is. Authored value, three cells. */
const MEET_NODES = 6;

/** How far in half-cell nodes from his house's door a merchant trades, and the longest walk from it to a spot on
 *  the front. Approximation: a little past the end of the longest market's front, and the way round its stalls. */
const FRONT_REACH_NODES = 16;
const FRONT_WALK_NODES = 24;

/** The nodes round its door a house has its stalls on when its work area has no open ground. Authored value. */
const DOOR_YARD_NODES = 3;

/**
 * Whether a talk of `merchant` with `customer` goes on: he is still posted at a market, and neither has a need
 * or a player's order to see to, which would take one away from it and back again.
 */
export function merchantTalkHolds(
  world: World,
  ctx: SystemContext,
  merchant: Entity,
  customer: Entity,
): boolean {
  const house = world.tryGet(merchant, JobAssignment)?.workplace;
  if (house === undefined || marketOf(world, ctx, house) === undefined) return false;
  // A player's order to talk is answered by this very talk.
  const calledAway = (e: Entity): boolean =>
    world.tryGet(e, NeedOrder)?.need !== 'enjoyment' && anyNeedPressing(world, ctx, e);
  return !calledAway(merchant) && !calledAway(customer);
}

/** The ground in front of `house` its merchants stand on, left to right: along its walls and behind its stalls, a
 *  place behind a stall named twice, so they spend about half of their time there. It is the house's work area on
 *  the door's side, as the viewer sees it, open to stand on, doorways left free, and a short walk from the door,
 *  so a wall across it leaves the merchants the part on their side. */
function stallFront(world: World, ctx: SystemContext, terrain: TerrainGraph, house: Entity): NodeId[] {
  const position = world.get(house, Position);
  const anchor = nodeOfPosition(position.x, position.y);
  const door = terrain.coordsOf(interactionCell(world, ctx, terrain, house));
  const walks = walkLengthsFrom(world, ctx.content, terrain, door.x, door.y, FRONT_WALK_NODES);
  if (walks === null) return [];
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  const doorways = buildingDoorwayNodes(world, ctx, terrain);
  const footprint = houseFootprintOf(ctx.content, world.get(house, Building));
  const body = houseBody(terrain, footprint, anchor);
  const front: NodeId[] = [];
  const add = (hx: number, hy: number): void => {
    if (hy <= door.y || !terrain.inBounds(hx, hy)) return;
    const node = terrain.nodeAt(hx, hy);
    if (!terrain.isWalkable(node) || blocked.has(node) || doorways.has(node)) return;
    const place = merchantPlace(terrain, body, node);
    if (place === 'none' || walkLengthTo(walks, hx, hy) > FRONT_WALK_NODES) return;
    if (!hasOpenSide(terrain, node, blocked)) return;
    front.push(node);
    if (place === 'counter') front.push(node);
  };
  for (const cell of footprint?.workArea ?? [])
    add(anchor.hx + footprintCellDx(anchor.hy, cell), anchor.hy + cell.dy);
  if (front.length === 0)
    for (let radius = 1; radius <= DOOR_YARD_NODES; radius++)
      for (let i = 0; i < hexRingLength(radius); i++)
        add(hexRingHx(door.x, door.y, radius, i), hexRingHy(door.y, radius, i));
  return front.sort((a, b) => terrain.xOf(a) - terrain.xOf(b) || a - b);
}

/** The `step`-th stop of an endless round over `count` spots in a row: every other one on the way out and the
 *  rest on the way back, so no hop is longer than two spots. */
function roundStop(step: number, count: number): number {
  const i = (step % count) * 2;
  return i < count ? i : 2 * count - 1 - i;
}

/**
 * The spot by his house's stalls `merchant` strolls to now. The merchants share the front out among them, each
 * going to and fro on his own stretch of it, so talk goes on all along the stalls. A spot another settler of
 * `standing` holds is passed over, and with his whole stretch taken he goes to any free one; undefined when there
 * is none. A pure read of the tick: the stroll keeps no state. Owner's design.
 */
export function stallSpot(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  house: Entity,
  merchant: Entity,
  standing: NodeBuckets,
): NodeId | undefined {
  const { jobType } = world.get(merchant, Settler);
  const crew = assignedWorkers(world, house).filter((e) => world.get(e, Settler).jobType === jobType);
  const place = Math.max(0, crew.indexOf(merchant));
  const front = stallFront(world, ctx, terrain, house);
  const share = front.length / Math.max(1, crew.length);
  const own = front.slice(Math.floor(place * share), Math.floor((place + 1) * share));
  const open = groundOutsideZone(world, ctx.content, terrain, merchant, entityNode(world, terrain, merchant));
  const isFree = (node: NodeId): boolean =>
    standing.at(terrain.xOf(node), terrain.yOf(node)).every((e) => e === merchant) && open?.(node) !== false;
  // Each sets off at his own moment, not all of them at once.
  const phase = Math.floor((place * STALL_STAND_TICKS) / Math.max(1, crew.length));
  const step = Math.floor((ctx.tick + phase) / STALL_STAND_TICKS);
  for (let i = 0; i < own.length; i++) {
    const node = own[roundStop(step + i, own.length)];
    if (node !== undefined && isFree(node)) return node;
  }
  return front.find(isFree);
}

/** Whether a merchant on `node` is by his house, whose `door` it is, and so may trade there. */
export function byHouse(terrain: TerrainGraph, node: NodeId, door: NodeId): boolean {
  const at = terrain.coordsOf(node);
  const { x, y } = terrain.coordsOf(door);
  return hexDistanceBetween(at.x, at.y, x, y) <= FRONT_REACH_NODES;
}

/** Whether somebody on `at` is near enough to `spot` to be met there. */
function isNear(at: HalfCellNode, spot: HalfCellNode): boolean {
  return hexDistanceBetween(at.hx, at.hy, spot.hx, spot.hy) <= MEET_NODES;
}

/**
 * Walk a `visit` on. The merchant goes to the spot his stroll had for him as the customer was called, or back to
 * it from an errand, and waits there; the customer heads for the front of his stall when he stands behind one, or
 * else for a node beside him. The spot stays the same for the whole visit, so neither ever walks after the other.
 * `inPlace` once they face each other across the stall, `met` once both are close elsewhere, and it is the customer
 * who then walks up to him; `lost` when no way leads there.
 */
export function walkVisit(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  merchant: Entity,
  customer: Entity,
): 'inPlace' | 'met' | 'underway' | 'lost' {
  const house = world.tryGet(merchant, JobAssignment)?.workplace;
  if (house === undefined) return 'lost';
  const nodeOf = (e: Entity): HalfCellNode => {
    const p = world.get(e, Position);
    return nodeOfPosition(p.x, p.y);
  };
  const coordsOf = (node: NodeId): HalfCellNode => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) });
  const at = nodeOf(merchant);
  const comer = nodeOf(customer);
  let spot = world.tryGet(merchant, MoveGoal)?.cell;
  if (spot === undefined) {
    const here = terrain.nodeAtClamped(at.hx, at.hy);
    if (byHouse(terrain, here, interactionCell(world, ctx, terrain, house, here))) spot = here;
    else {
      // Something cut his walk to the stalls short.
      spot = stallSpot(world, ctx, terrain, house, merchant, stationaryOwnedSettlers(world));
      if (spot === undefined) return 'lost';
      redirectRoute(world, merchant, spot);
    }
  }
  const stall = coordsOf(spot);
  const footprint = houseFootprintOf(ctx.content, world.get(house, Building));
  const body = houseBody(terrain, footprint, nodeOf(house));
  const counter = walkToCounter(world, ctx, terrain, body, merchant, stall, customer);
  if (counter !== 'none') return counter;
  if (isNear(at, stall) && isNear(comer, at)) return 'met';
  const goal = world.tryGet(customer, MoveGoal)?.cell;
  if (goal !== undefined ? standsBeside(coordsOf(goal), stall) : standsBeside(comer, stall))
    return 'underway';
  const beside = nodeBeside(world, ctx, terrain, customer, stall);
  if (beside === undefined) return 'lost';
  redirectRoute(world, customer, beside);
  return 'underway';
}

/** Send `customer`, whose talk is over, back to where it stood with nothing to do as it was called, so the ground
 *  before the stalls is free for the next one. One called from its work goes back to that of itself. */
export function leaveStalls(world: World, ctx: SystemContext, terrain: TerrainGraph, customer: Entity): void {
  const from = world.tryGet(customer, VisitRest)?.from;
  if (from === undefined || anotherSystemOwns(world, customer) || isTravelling(world, customer)) return;
  const spot = { hx: terrain.xOf(from), hy: terrain.yOf(from) };
  const isTaken = stationaryOwnedSettlers(world)
    .at(spot.hx, spot.hy)
    .some((e) => e !== customer);
  const node = isTaken
    ? nodeBeside(world, ctx, terrain, customer, spot)
    : nearestStand(world, ctx, terrain, customer, [spot]);
  if (node !== undefined) redirectRoute(world, customer, node);
}
