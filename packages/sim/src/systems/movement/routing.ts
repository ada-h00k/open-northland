import {
  Engagement,
  MoveGoal,
  Obstructed,
  PathFollow,
  PathRequest,
  PathRoute,
  Person,
  PlayerOrder,
  Position,
  pathFollowRecord,
  pathLegTicks,
  type RouteStops,
  StandIn,
  Stranded,
  stopPoint,
  stopX,
  stopY,
  WalkFacing,
} from '../../components/index.js';
import { type Fixed, fx, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { positionXOfNode, positionYOfNode } from '../../nav/halfcell.js';
import { RACE_SLICE_EXPLORED, straightenColumnSteps } from '../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { ROW_STEP, worldDistance, worldX } from '../../nav/world-metric.js';
import type { System, SystemContext } from '../context.js';
import { type ForbiddenZoneView, walkZone, ZonedBlocks } from '../forbidden-zone/index.js';
import { routeFound } from '../settlers/lost-way.js';
import { isValidNodeId } from '../spatial/nodes.js';
import { type ChaseAsk, chasedUnitNode } from './chase-route.js';
import type { LiveRoutes } from './group-routes.js';
import { liveRoutesKey, liveRoutesOf } from './live-routes.js';
import { layMarches, type MarchWay } from './march/parties.js';
import { MARCH_MIN_NODES } from './march/plan.js';
import { dropPath, restartLeg } from './nav-state.js';
import { NO_PLAYER, type PathDrain, pathDrainOf } from './path-drain.js';
import { freePlace, type PendingRoute, type RouteAsk, routeAskOf } from './route-ask.js';
import { grindStartCell, routeStartCell } from './route-start.js';
import { settlerTraversal } from './traversal.js';
import { beginWalkTurn } from './turning.js';

/**
 * The pathfinder's per-tick work budget, in A*-settled nodes: what search time is proportional to.
 * Autonomous walks share this budget. Player orders drain in their application tick, sharing the long
 * searches among those who march together. Approximation: a tick-time guard, not data-pinned.
 */
const PATHFINDING_NODE_BUDGET_PER_TICK = 16384;

/**
 * The goal side's race slice once the tick's budget is spent, when only player orders still route. Past
 * the budget a settle count cuts nobody, so these searches trade the cost of refuting a sealed goal
 * (the forward side floods four times the pocket's size) for a long open route's (a quarter of its
 * remainder in goal-side settles rather than all of it). Authored.
 */
const OVER_BUDGET_GOAL_SLICE_EXPLORED = RACE_SLICE_EXPLORED / 4;

/**
 * Drains pending path requests into followable paths, lowest entity id first until the tick's node budget
 * is spent; player orders still route after it is spent. A route that cannot be found flags the request
 * for the planner rather than retrying silently.
 */
export const pathfindingSystem: System = (world, ctx) => {
  const terrain = ctx.terrain;
  if (terrain === undefined) return; // mapless sim: nothing to route over
  drainPathRequests(world, ctx, terrain, PATHFINDING_NODE_BUDGET_PER_TICK);
};

/**
 * The request-serving pass with an explicit `nodeBudget`, so a test can exercise the budget cut. The
 * budget is checked before each request and the overshooting one still completes, so a tick always
 * serves at least one pending request. What laying out marches costs is not counted.
 */
export function drainPathRequests(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  nodeBudget: number,
): void {
  // Serve in ascending entity-id order so the per-tick budget cut is canonical, never insertion order.
  const requests = world.canonicalQuery(PathRequest);
  if (requests.length === 0) return;
  const drain = pathDrainOf(world, ctx, terrain);
  const { spent, claimedStandIns } = drain;
  const marches = layMarches(world, ctx, terrain, drain, requests);
  // The marches' own searches stay out of the budget: a guide that used it up, on a march that dealt nobody a
  // way, would hold every request back and be searched for again next tick.
  const laid = spent.explored;
  for (let i = 0; i < requests.length; i++) {
    const e = requests[i] as Entity;
    // A player order must not trickle into motion in entity-id order: whoever has no lane of a march still
    // receives his own route in this tick.
    const playerOrdered = world.has(e, PlayerOrder);
    const planned = marches.get(e);
    const lane = planned?.path ?? null;
    const overBudget = spent.explored - laid >= nodeBudget;
    if (overBudget && !playerOrdered && lane === null) continue;
    drain.goalSlice = overBudget ? OVER_BUDGET_GOAL_SLICE_EXPLORED : RACE_SLICE_EXPLORED;
    const req = world.get(e, PathRequest);
    if (req.failed) continue;
    if (req.grind && movedSinceGrindAsk(world, terrain, e, req.start)) {
      // The walker moved on while the ask waited: it made progress, so it keeps its route.
      world.remove(e, PathRequest);
      continue;
    }
    drain.mask?.catchUp();

    const ask = routeAskOf(world, ctx, terrain, drain, e, req);
    // A man of a band may have been dealt the place of another. A chase leaves the march's own goal alone: he
    // walks on there once the wall or the enemy on the way has fallen.
    if (planned !== undefined && !ask.chases) orderTo(world, e, planned.asked);
    const { path, asked, goal, standIn, zoned } = routeFor(
      world,
      ctx,
      terrain,
      drain,
      requests,
      req,
      ask,
      planned,
    );
    if (path !== null) {
      if (standIn) claimedStandIns.add(goal);
      noteStandIn(world, e, asked, standIn ? goal : null);
    }
    // A person walks a column straight; a creature keeps every edge. A copy: a found path may be shared.
    const nodes: NodeId[] =
      path === null ? [] : (world.has(e, Person) ? straightenColumnSteps(terrain, path) : path).slice();
    // A grind reroute that found the route already walked keeps it; any other answer replaces it.
    if (req.grind) {
      if (path !== null && walksRoute(world, e, nodes)) {
        holdGrindRoute(world, e);
        continue;
      }
      dropPath(world, e);
    }
    if (path === null) {
      const refused = world.mut(e, PathRequest);
      refused.failed = true;
      if (zoned) refused.zoned = true;
      // A refusal's readers (a wall breach, the sealed-target check) search again from the start tried here.
      refused.start = ask.asked;
      // A failed mid-walk reroute keeps the live path, so the walker plays its old route out and parks on a
      // cell centre rather than freezing mid-leg. A failed grind ask has already dropped it.
      continue;
    }

    takeUpRoute(world, ctx, terrain, e, req, nodes, ask.stepEnd, ask.blocked);
  }
  drain.reset();
}

/** The answer to one {@link RouteAsk}. */
interface FoundRoute {
  /** The way, null when none leads there. */
  readonly path: readonly NodeId[] | null;
  /** The node the walker was sent to. */
  readonly asked: NodeId;
  /** The node the way ends on, or the search was for. */
  readonly goal: NodeId;
  /** Whether {@link goal} stands in for {@link asked}. */
  readonly standIn: boolean;
  /** Whether the search found a way that the player's forbidden zone then refused. */
  readonly zoned: boolean;
}

/**
 * The way `ask`'s walker takes: the `planned` one its march dealt it, else its own search, then bent round
 * its player's forbidden zone, beside the mates already marching, or to a chase's place by its target. Each
 * step starts from the answer of the one before, so their order decides the route.
 */
function routeFor(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  drain: PathDrain,
  requests: readonly Entity[],
  req: PendingRoute,
  ask: RouteAsk,
  planned: MarchWay | undefined,
): FoundRoute {
  const { e, traversal, player, attackMoves, structures, bodies, searched, start, chases } = ask;
  const playerOrdered = world.has(e, PlayerOrder);
  const lane = planned?.path ?? null;
  const asked = planned?.asked ?? req.goal;
  let goal =
    planned?.goal ?? (chases ? req.goal : freePlace(world, ctx, terrain, drain, ask, drain.claimedStandIns));
  let standIn = goal !== asked;
  // Only a player's order moves a group; economy walks keep their own exact routes.
  const group =
    traversal === 'land' && playerOrdered && isValidNodeId(terrain, start) && isValidNodeId(terrain, goal);
  if (group) drain.refreshGroup();
  // The labels read the structures alone: an attack-move's walls and a hostile body are not in them.
  const labelled =
    traversal === 'land' && !attackMoves && isValidNodeId(terrain, start) && isValidNodeId(terrain, goal);
  const sealed = labelled && drain.sealedApart(start, goal);
  const goalOpen =
    labelled && !sealed && (searched === null || searched.posts === 0) && drain.goalOutgrowsProbe(goal);
  // A member ordered after the others left takes up a route one of them still walks. A chase keeps its
  // own search, its goal being a contact node a few steps off, and so does a reroute, which asks for
  // another way than the one it walks.
  const joinsLiveRoutes =
    group && player !== undefined && !req.grind && !req.retainRoute && !world.has(e, Engagement);
  const liveRoutes: LiveRoutes | undefined = joinsLiveRoutes
    ? {
        key: liveRoutesKey(player, attackMoves, bodies !== null),
        read: () =>
          liveRoutesOf(world, ctx.content, terrain, player, attackMoves, bodies !== null, ask.blocked),
      }
    : undefined;
  let path: readonly NodeId[] | null = sealed
    ? null
    : (lane ??
      drain.routeUnder(
        searched ?? structures,
        start,
        goal,
        group,
        player ?? NO_PLAYER,
        attackMoves,
        traversal,
        goalOpen,
        liveRoutes,
      ));
  const zone = path === null || traversal !== 'land' ? null : walkZone(world, ctx.content, terrain, e);
  let zoned = false;
  if (path !== null && zone !== null) {
    const kept = keptOutside(world, terrain, drain, req, zone, ask, path, goal);
    zoned = kept === null;
    path = kept;
  }
  // A soldier who sets out after his mates walks beside them, not in their line.
  if (
    joinsLiveRoutes &&
    lane === null &&
    bodies !== null &&
    path !== null &&
    path.length >= MARCH_MIN_NODES
  ) {
    const beside = drain.marchingMates(requests).near(e, player);
    path = drain.marchPlanner().besideMates(bodies, drain.occupied(structures), path, beside) ?? path;
  }
  if (chases) {
    const chase: ChaseAsk = {
      asker: e,
      player: player ?? NO_PLAYER,
      toward: chasedUnitNode(world, terrain, e) ?? goal,
      ownNode: standsOn(world, terrain, e, start) && !drain.standsAnother(start) ? start : undefined,
      structures,
      bodies: ask.blocked,
      occupied: drain.occupied(structures),
    };
    path = drain.chaseStands(requests).route(chase, path, drain.spent);
    const end = path?.at(-1);
    if (end !== undefined && end !== goal) {
      goal = end;
      standIn = true;
    }
  }
  // An attack-move goes for what seals its goal off: the bodies it fights shape its route, never refuse it.
  if (!chases && path === null && bodies !== null && world.tryGet(e, PlayerOrder)?.attackMove !== undefined) {
    const through = drain.besideTargetsFor(player ?? NO_PLAYER, structures, attackMoves);
    if (through.posts < bodies.posts) {
      path = drain.routeUnder(
        through,
        start,
        goal,
        group,
        player ?? NO_PLAYER,
        attackMoves,
        traversal,
        false,
      );
    }
  }
  return { path, asked, goal, standIn, zoned };
}

/**
 * `path`, the route of `ask`'s walker to `goal`, as its player's forbidden `zone` lets it walk: round the
 * zone where it crosses, null when no way leads round. One that starts inside only leads out, and ends on
 * the first open ground if it goes back in, for the planner to take the walker on from there.
 */
function keptOutside(
  world: World,
  terrain: TerrainGraph,
  drain: PathDrain,
  req: { readonly retainRoute?: true | undefined },
  zone: ForbiddenZoneView,
  ask: RouteAsk,
  path: readonly NodeId[],
  goal: NodeId,
): readonly NodeId[] | null {
  const { e } = ask;
  const overlay = ask.searched ?? ask.structures;
  const at = world.tryGet(e, Position);
  // A walker between two nodes may be asked from a closed one he only walks beside.
  const start =
    at === undefined || req.retainRoute || !zone.closes(ask.start)
      ? ask.start
      : routeStartCell(terrain, at.x, at.y, 'land', new ZonedBlocks(overlay, zone.closedNodes));
  if (zone.closes(start) || (zone.isScrap(start) && !zone.isScrap(goal))) {
    const out = path.findIndex((node) => !zone.holds(node));
    if (out < 0 || !zone.closesAfter(path, out)) return path;
    const end = path[out] as NodeId;
    if (world.has(e, MoveGoal)) world.mut(e, MoveGoal).cell = end;
    return path.slice(0, out + 1);
  }
  if (!zone.closesAfter(path, 0)) return path;
  return zone.mayWalk(start, goal) ? drain.routeRound(zone, overlay, start, goal) : null;
}

/** Make `asked` the node `e` is ordered to. */
function orderTo(world: World, e: Entity, asked: NodeId): void {
  const intent = world.tryGet(e, MoveGoal);
  if (intent !== undefined && intent.cell !== asked) world.mut(e, MoveGoal).cell = asked;
  const attackMove = world.tryGet(e, PlayerOrder)?.attackMove;
  if (attackMove !== undefined && attackMove.goal !== asked)
    world.mut(e, PlayerOrder).attackMove = { ...attackMove, goal: asked };
}

/** Record that `e`'s route to `asked` ends at `at` instead, a free node beside a crowded goal; null for a
 *  route that ends where it was asked to. */
function noteStandIn(world: World, e: Entity, asked: NodeId, at: NodeId | null): void {
  if (at === null) {
    world.remove(e, StandIn);
    return;
  }
  // Keep the intent in step with the delivered route, or the planner would re-route back at the occupied
  // original every tick; the drive learns where it was stood in from the marker.
  const goalIntent = world.tryMut(e, MoveGoal);
  if (goalIntent !== undefined) goalIntent.cell = at;
  // Written only on a change: a stood-in walker re-routes to the same stand-in most ticks.
  const stood = world.tryGet(e, StandIn);
  if (stood?.goal !== asked || stood.at !== at) world.add(e, StandIn, { goal: asked, at });
}

/**
 * Set `e` walking `nodes`, the route found for `req`, in place of whatever it walked: a step it is partway
 * through and the pace of that step carry over. `stepEnd` is where that step ends when the route starts
 * there, `blocked` the ground the route was planned on. Takes `nodes` over.
 */
function takeUpRoute(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  req: { readonly start: NodeId; readonly goal: NodeId; readonly retainRoute?: true | undefined },
  nodes: NodeId[],
  stepEnd: NodeId | undefined,
  blocked: BlockOverlay,
): void {
  // Keep a route's start when it is still ahead of an active step: skipping it would also skip its
  // terrain and node charge. A start behind the new heading is bypassed rather than backing up;
  // a blocked start only permits escape, never a return to its centre.
  const previous = world.tryGet(e, PathFollow);
  const previousRoute = world.tryGet(e, PathRoute);
  const previousStops = previousRoute?.nodes;
  // A topology reroute starts at the end of the retained safe prefix. Finish that prefix
  // before the detour.
  if (req.retainRoute && previous !== undefined && previousStops?.at(-1) === req.start) {
    const spliced = previousStops.concat(nodes.slice(1));
    world.mut(e, PathRoute).nodes = spliced;
    endGrindHold(world, e);
    settleRoute(world, e, req.goal);
    return;
  }
  const width = terrain.width;
  const oldTarget = previous && previousStops?.[previous.index];
  const oldStart = previous && previousStops?.[previous.index - 1];
  const activeCost = previous?.legCost ?? 0;
  const position = world.tryGet(e, Position);
  const moved =
    oldStart !== undefined &&
    position !== undefined &&
    (position.x !== stopX(width, oldStart) || position.y !== stopY(width, oldStart));
  const oldPace =
    activeCost > 0
      ? (previous?.legPace ??
        (moved && oldTarget !== undefined && oldStart !== undefined
          ? fx.divCeil(
              worldDistance(
                stopX(width, oldStart),
                stopY(width, oldStart),
                stopX(width, oldTarget),
                stopY(width, oldTarget),
              ),
              fx.fromInt(activeCost),
            )
          : undefined))
      : undefined;
  // A walker partway through a step finishes it along its edge before the new route, however sharply
  // that route then turns.
  const finishesStep = moved && stepEnd !== undefined && nodes[0] === stepEnd;
  let index =
    nodes.length < 2 ||
    finishesStep ||
    (activeCost > 0 &&
      position !== undefined &&
      nodes[0] !== undefined &&
      !blocked.has(nodes[0]) &&
      startIsAhead(width, position, nodes))
      ? 0
      : 1;
  // Keep the departed leg in the route history when its new start is still ahead. A later
  // closure needs that history to turn back safely.
  if (index === 0 && oldStart !== undefined) {
    nodes.unshift(oldStart);
    index = 1;
  }
  const route: RouteStops = { width, nodes };
  world.add(e, PathRoute, route);
  endGrindHold(world, e);
  const firstTarget = nodes[index];
  const turns = world.has(e, WalkFacing);
  world.add(
    e,
    PathFollow,
    pathFollowRecord({
      index,
      legElapsed: activeCost > 0 && previous !== undefined ? pathLegTicks(previous, ctx.tick - 1) : 0,
      legCost: activeCost,
      legPace: oldPace,
      departureCharged: previous?.departureCharged,
      bootsDegree: previous?.bootsDegree,
      towardX: turns || firstTarget === undefined ? undefined : stopX(width, firstTarget),
      towardY: turns || firstTarget === undefined ? undefined : stopY(width, firstTarget),
    }),
  );
  if (position !== undefined && firstTarget !== undefined && turns) {
    beginWalkTurn(world, e, position, stopPoint(width, firstTarget, turnTarget));
  }
  settleRoute(world, e, req.goal);
}

/** Whether `e` stands still on the centre of `node`. */
function standsOn(world: World, terrain: TerrainGraph, e: Entity, node: NodeId): boolean {
  const p = world.tryGet(e, Position);
  if (p === undefined || world.has(e, PathFollow) || !isValidNodeId(terrain, node)) return false;
  const y = terrain.yOf(node);
  return p.x === positionXOfNode(terrain.xOf(node), y) && p.y === positionYOfNode(y);
}

/** A route installed answers its request and ends any stranded park; one to the work a lost settler
 *  waited on is its way found. */
function settleRoute(world: World, e: Entity, goal: NodeId): void {
  world.remove(e, PathRequest);
  world.remove(e, Stranded);
  routeFound(world, e, goal);
}

/** Whether `e` still walks a route but no longer stands nearest `start`, the node its grind ask is from. */
function movedSinceGrindAsk(world: World, terrain: TerrainGraph, e: Entity, start: NodeId): boolean {
  const p = world.tryGet(e, Position);
  if (p === undefined || !world.has(e, PathFollow)) return false;
  return grindStartCell(world, terrain, e, p.x, p.y, settlerTraversal(world, e)) !== start;
}

/** A hold covers only the route a grind ask kept: any route routing installs asks at its next stall. */
function endGrindHold(world: World, e: Entity): void {
  if ((world.tryGet(e, Obstructed)?.hold ?? 0) > 0) world.mut(e, Obstructed).hold = 0;
}

/** Whether `nodes` is the tail of the route `e` walks from its live leg's start, so taking it would aim
 *  the walker at the target it already walks toward. */
function walksRoute(world: World, e: Entity, nodes: readonly NodeId[]): boolean {
  const follow = world.tryGet(e, PathFollow);
  const stops = world.tryGet(e, PathRoute)?.nodes;
  if (follow === undefined || stops === undefined || nodes.length < 2) return false;
  const offset = follow.index - 1;
  if (offset < 0 || stops.length - offset !== nodes.length) return false;
  for (let i = 0; i < nodes.length; i++) {
    if (stops[offset + i] !== nodes[i]) return false;
  }
  return true;
}

/** Keep the route a grind reroute found unchanged, restarting its leg as a fresh install would; the walker
 *  then waits out as many windows as it has ground through before asking again. */
function holdGrindRoute(world: World, e: Entity): void {
  restartLeg(world, e);
  world.remove(e, PathRequest);
  world.remove(e, Stranded);
  const obstruction = world.tryMut(e, Obstructed);
  if (obstruction !== undefined) obstruction.hold = obstruction.reroutes;
}

function startIsAhead(width: number, position: { x: Fixed; y: Fixed }, nodes: readonly NodeId[]): boolean {
  const start = nodes[0];
  const next = nodes[1];
  if (start === undefined || next === undefined) return false;
  const startX = stopX(width, start);
  const startY = stopY(width, start);
  const nextX = stopX(width, next);
  const nextY = stopY(width, next);
  const approachX = worldX(startX, startY) - worldX(position.x, position.y);
  const approachY = fx.mul(fx.sub(startY, position.y), ROW_STEP);
  const outgoingX = worldX(nextX, nextY) - worldX(startX, startY);
  const outgoingY = fx.mul(fx.sub(nextY, startY), ROW_STEP);
  // The outgoing vector spans one lattice step; the integer dot product needs no normalization.
  return approachX * outgoingX + approachY * outgoingY > 0;
}

/** {@link beginWalkTurn}'s target point, reused so an install allocates none. */
const turnTarget = { x: ZERO, y: ZERO };
