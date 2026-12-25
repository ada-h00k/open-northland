import {
  Engagement,
  Fleeing,
  Owner,
  PathFollow,
  PathRoute,
  PlayerOrder,
  Position,
  stopX,
  stopY,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { NEAREST_NODE_SEARCH_CAP, UnblockedNodes } from '../../nav/nearest.js';
import type { NodeId, TerrainGraph, Traversal } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { buildingDoorwayNodes } from '../footprint/index.js';
import { isValidNodeId } from '../spatial/nodes.js';
import { attackMoveBlocks } from './attack-move-blocks.js';
import { type ColliderWalkBlocks, hasBodyCollision } from './collision/index.js';
import { isMarching } from './march/marching.js';
import { liveStepEnd } from './nav-state.js';
import { NO_PLAYER, type PathDrain } from './path-drain.js';
import { routeStartCell } from './route-start.js';
import { settlerTraversal } from './traversal.js';

/** What a request asks for. */
export interface PendingRoute {
  readonly start: NodeId;
  readonly goal: NodeId;
  readonly retainRoute?: true | undefined;
  readonly grind?: true | undefined;
}

/** One request with the ground it routes over. */
export interface RouteAsk {
  readonly e: Entity;
  readonly goal: NodeId;
  readonly traversal: Traversal;
  readonly player: number | undefined;
  /** Whether it attack-moves, through walls and the bodies it fights. */
  readonly attackMoves: boolean;
  /** Whether it is a fighter's chase, which finds its own place at the end of its route. */
  readonly chases: boolean;
  /** The walls it routes by. */
  readonly structures: BlockOverlay;
  /** {@link structures} and the enemy bodies a collider keeps off; null for a ghost. */
  readonly bodies: ColliderWalkBlocks | null;
  /** The bodies its search keeps off: a chase plans under those it cannot fight its way through, and weighs
   *  the ones it fights after (`chase-route.ts`). */
  readonly searched: ColliderWalkBlocks | null;
  readonly blocked: BlockOverlay;
  /** Where the step it is partway through ends, when the route starts there. */
  readonly stepEnd: NodeId | undefined;
  /** The start it asked from, and the one its route is found from. */
  readonly asked: NodeId;
  readonly start: NodeId;
}

export function routeAskOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  drain: PathDrain,
  e: Entity,
  req: PendingRoute,
): RouteAsk {
  const traversal = settlerTraversal(world, e);
  const collides = traversal === 'land' && hasBodyCollision(world, ctx.content, e);
  const player = world.tryGet(e, Owner)?.player;
  const attackMoves =
    traversal === 'land' && player !== undefined && world.tryGet(e, PlayerOrder)?.attackMove !== undefined;
  const actual = drain.dynamicOnly();
  const structures = attackMoves ? attackMoveBlocks(world, ctx, terrain, player).blocked : actual;
  const bodies = collides ? drain.blockedFor(player ?? NO_PLAYER, structures, attackMoves) : null;
  const blocked = bodies ?? structures;
  // A grind reroute plans as if its live route were already dropped, which it is unless the answer matches.
  const stepEnd =
    req.retainRoute || req.grind || !finishesStepOnReroute(world, e)
      ? undefined
      : freeStepEnd(world, e, blocked);
  const asked = startBesideBlocks(world, terrain, e, req, traversal, structures);
  // A collider's chase, its grind reroute's included. A reroute that keeps the live route on a refusal
  // (a gate or wall closed across it) is planned as any collider's; the chase asks again on its cadence.
  const chases = bodies !== null && !req.retainRoute && world.has(e, Engagement);
  const searched = chases ? drain.besideTargetsFor(player ?? NO_PLAYER, structures, attackMoves) : bodies;
  return {
    e,
    goal: req.goal,
    traversal,
    player,
    attackMoves,
    chases,
    structures,
    bodies,
    searched,
    blocked,
    stepEnd,
    asked,
    start: stepEnd ?? asked,
  };
}

/** Nodes a crowd's search for places visits per man: past the bodies, walls and doorways among them. Authored. */
const CROWD_NODES_PER_MAN = 4;

/** Men sent off together over the same ground. */
export interface Crowd {
  readonly size: number;
  /** The free nodes round each goal somebody else holds, dealt out nearest first. */
  readonly round: Map<NodeId, UnblockedNodes>;
}

/** The goal of `ask`, or the free node nearest it on its side of every wall when a standing unit holds it or
 *  `taken` does, so walkers fan out around a crowded node. Colliders alone: a ghost's goal must stay exact.
 *  With a `crowd` its places keep off one another too, and the caller adds each answer to `taken`. */
export function freePlace(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  drain: PathDrain,
  ask: RouteAsk,
  taken: ReadonlySet<NodeId>,
  crowd?: Crowd,
): NodeId {
  const { goal, structures } = ask;
  // A walker already standing there has arrived, however crowded.
  if (ask.bodies === null || goal === ask.start || !isValidNodeId(terrain, goal) || structures.has(goal))
    return goal;
  const occupied = drain.occupied(structures);
  if (!occupied.has(goal) && (crowd === undefined || !taken.has(goal))) return goal;
  let round = crowd?.round.get(goal);
  if (round === undefined) {
    round = new UnblockedNodes(terrain, goal, occupied, {
      claimed: taken,
      walls: structures,
      avoid: buildingDoorwayNodes(world, ctx, terrain),
      reachable: (node) => !drain.sealedApart(goal, node),
      sealedFallback: true,
      cap: Math.max(NEAREST_NODE_SEARCH_CAP, CROWD_NODES_PER_MAN * (crowd?.size ?? 1)),
    });
    crowd?.round.set(goal, round);
  }
  return round.next() ?? goal;
}

/** The request's start, or the nearest open bracket node when it asks from a blocked one beside the walker:
 *  a route from a wall node may leave it on the wall's far side. A start at a kept route's end stays. */
function startBesideBlocks(
  world: World,
  terrain: TerrainGraph,
  e: Entity,
  req: { readonly start: NodeId; readonly retainRoute?: true | undefined },
  traversal: Traversal,
  blocked: BlockOverlay,
): NodeId {
  const p = world.tryGet(e, Position);
  if (req.retainRoute || p === undefined || !blocked.has(req.start)) return req.start;
  return routeStartCell(terrain, p.x, p.y, traversal, blocked);
}

/** Whether `e` finishes its live step before taking a new route: a player's walk and a run from danger,
 *  whose re-aims a click or a threat can repeat every few ticks. A chase, an attack-move's included, keeps
 *  cutting toward its target once it is near, which lets a crowd settle round an enemy without walking each
 *  step out first. */
function finishesStepOnReroute(world: World, e: Entity): boolean {
  if (world.has(e, Engagement)) return isMarching(world, e);
  return world.has(e, PlayerOrder) || world.has(e, Fleeing);
}

/**
 * The node ending the step `e` is partway through, when it is free to route from. Starting there keeps the
 * walker on the lattice: from the middle of an edge it would otherwise cut toward the new route's second
 * node, a heading its facing and walk clip cannot show. Undefined for a walker standing on a node.
 * Approximation of the original, whose walk is an atomic one-step action; whether an order can cut that
 * step short is unconfirmed.
 */
function freeStepEnd(world: World, e: Entity, blocked: BlockOverlay): NodeId | undefined {
  const follow = world.tryGet(e, PathFollow);
  const route = world.tryGet(e, PathRoute);
  const p = world.tryGet(e, Position);
  if (follow === undefined || route === undefined || p === undefined) return undefined;
  const from = route.nodes[follow.index - 1];
  if (from === undefined || (stopX(route.width, from) === p.x && stopY(route.width, from) === p.y))
    return undefined;
  const end = liveStepEnd(follow.index, route.nodes);
  const node = end === undefined ? undefined : route.nodes[end];
  return node === undefined || blocked.has(node) ? undefined : node;
}
