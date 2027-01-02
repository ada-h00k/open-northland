import { type Fixed, fx, ULP, ZERO } from '../../core/fixed.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import {
  type CorridorEntry,
  corridorBoxGap,
  corridorIndexOf,
  followCorridor,
  type NodeStops,
  type SearchStats,
} from '../../nav/pathfinding/index.js';
import { type NodeId, nodeLatticeDistance, type TerrainGraph } from '../../nav/terrain/index.js';
import { GroupLanes } from './group-lanes.js';

/**
 * How far (Manhattan half-cell nodes) a goal may lie from a shared route that leads to it, and from a
 * vehicle's route its start as well (`vehicles/order-routes.ts`). Authored: wide enough that a hundred
 * men, spread over the player's formation or an AI assault ring, share one route from its far corner.
 */
export const GROUP_AREA_RADIUS_NODES = 48;

/**
 * The least length, in nodes, of a route worth sharing. Below it a member's own search costs about what
 * the hops on and off the corridor would, so it routes alone. Authored.
 */
export const SHARED_ROUTE_MIN_NODES = 96;

/** The settle cap of a met member's search off the shared route. Authored: a fraction of a cross-map
 *  search. */
const MEETING_EXIT_MAX_EXPLORED = 8192;

/**
 * The way off a shared route for a member whose own search met it: up to this many nodes however it
 * winds, since a slot among the bodies and walls by the goal lies a few nodes off the route in a straight
 * line and a fair way round them. Authored: twice the group's area.
 */
const MEETING_EXIT: CorridorEntry = {
  hopNodes: 2 * GROUP_AREA_RADIUS_NODES,
  legMaxExplored: MEETING_EXIT_MAX_EXPLORED,
};

/** The largest stop mark before the stamps wrap and are cleared. */
const MAX_STOP_MARK = 0x7fffffff;

/** One terrain's stop stamps for {@link GroupRoutes.meetingStops}, held while a member's search runs. */
class StopStamps {
  readonly stamps: Int32Array;
  private mark = 0;

  constructor(nodeCount: number) {
    this.stamps = new Int32Array(nodeCount);
  }

  next(): number {
    if (this.mark === MAX_STOP_MARK) {
      this.stamps.fill(0);
      this.mark = 0;
    }
    this.mark += 1;
    return this.mark;
  }
}

const stopStampsByTerrain = new WeakMap<TerrainGraph, StopStamps>();

interface GroupRoute {
  readonly blocked: BlockOverlay;
  readonly path: readonly NodeId[];
  readonly meanWeight: Fixed;
}

/** A route an earlier walker still walks, kept for askers of the same player, order kind and body rule. */
interface LiveRoute extends GroupRoute {
  readonly walkers: number;
}

/** The live routes an asker may join: their walkers' key (player, order kind and body rule) and their read. */
export interface LiveRoutes {
  readonly key: number;
  readonly read: () => readonly (readonly NodeId[])[];
}

/**
 * One tick's group-move routes, so an army's search is run in full once. A band's guide (`march/plan.ts`) or
 * a man who marches with none searches on his own, ending on the first shared route his search settles a
 * node of and following that route from there, and offers the result to the ones after him. Every member
 * routes in the same tick.
 */
export class GroupRoutes {
  private readonly routes: GroupRoute[] = [];
  /** Routes still walked when their walkers were first read this drain, which a member's own search
   *  may end on. */
  private readonly live: LiveRoute[] = [];
  /** The keys whose live routes were read, per overlay. */
  private readonly liveRead = new Map<BlockOverlay, Set<number>>();
  private readonly terrain: TerrainGraph;
  private readonly lanes: GroupLanes;
  private version = -1;
  constructor(terrain: TerrainGraph) {
    this.terrain = terrain;
    this.lanes = new GroupLanes(terrain);
  }

  /** Footprint membership can change during a drain. Never reuse a lane checked before that change. */
  refresh(version: number): void {
    if (version === this.version) return;
    this.version = version;
    this.routes.length = 0;
    this.live.length = 0;
    this.liveRead.clear();
    this.lanes.reset();
  }

  /**
   * The nodes of every route under `blocked` that passes within the group's area of `goal`, with `walkers`
   * the live ones of that key too: a member's own search ends on the first of them it settles, and
   * {@link followMeeting} takes the route up from there. Null when no route qualifies. Valid until the
   * next call.
   */
  meetingStops(blocked: BlockOverlay, goal: NodeId, walkers: number | undefined): NodeStops | null {
    let stops: StopStamps | undefined;
    let mark = 0;
    for (const route of this.passing(blocked, goal, walkers)) {
      if (stops === undefined) {
        stops = stopStampsByTerrain.get(this.terrain);
        if (stops === undefined) {
          stops = new StopStamps(this.terrain.nodeCount);
          stopStampsByTerrain.set(this.terrain, stops);
        }
        mark = stops.next();
      }
      for (const node of route.path) stops.stamps[node] = mark;
    }
    return stops === undefined ? null : { stamps: stops.stamps, mark };
  }

  /**
   * The route to `goal` that follows a shared route from where `onto` ends on it, `onto` being a search
   * {@link meetingStops} ended; the first offered route holding that node. Null when the way off the
   * route by the goal fails, and the member then searches alone.
   */
  followMeeting(
    blocked: BlockOverlay,
    onto: readonly NodeId[],
    goal: NodeId,
    stats: SearchStats,
    walkers: number | undefined,
  ): NodeId[] | null {
    const met = onto.at(-1);
    if (met === undefined) return null;
    for (const route of this.passing(blocked, goal, walkers)) {
      if (corridorIndexOf(this.terrain, route.path, met) === undefined) continue;
      const joined = followCorridor(
        this.terrain,
        route.path,
        onto,
        goal,
        blocked,
        stats,
        GROUP_AREA_RADIUS_NODES,
        MEETING_EXIT,
      );
      return joined === null ? null : this.lanes.departEarly(blocked, joined, goal, route.meanWeight);
    }
    return null;
  }

  /** The routes under `blocked` that pass within the group's area of `goal`: this drain's, then with
   *  `walkers` the live ones of that key. */
  private passing(blocked: BlockOverlay, goal: NodeId, walkers: number | undefined): GroupRoute[] {
    const passesBy = (route: GroupRoute): boolean =>
      route.blocked === blocked && corridorBoxGap(this.terrain, route.path, goal) <= GROUP_AREA_RADIUS_NODES;
    const passing = this.routes.filter(passesBy);
    if (walkers === undefined) return passing;
    return [...passing, ...this.live.filter((route) => route.walkers === walkers && passesBy(route))];
  }

  /**
   * Take in the routes still walked under `blocked`, read once per drain, overlay and key, for
   * {@link meetingStops}: a member ordered after the others left ends its search on one of them.
   */
  offerLive(blocked: BlockOverlay, live: LiveRoutes): void {
    let read = this.liveRead.get(blocked);
    if (read === undefined) {
      read = new Set();
      this.liveRead.set(blocked, read);
    }
    if (read.has(live.key)) return;
    read.add(live.key);
    for (const path of live.read()) this.live.push({ ...this.routeOf(blocked, path), walkers: live.key });
  }

  /** Offer a member's own full route to the rest of its group. */
  offer(blocked: BlockOverlay, path: readonly NodeId[]): void {
    if (path.length < SHARED_ROUTE_MIN_NODES) return;
    this.routes.push(this.routeOf(blocked, path));
  }

  private routeOf(blocked: BlockOverlay, path: readonly NodeId[]): GroupRoute {
    let length = ZERO,
      cost = ZERO;
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1],
        to = path[i];
      if (from === undefined || to === undefined) continue;
      const distance = nodeLatticeDistance(this.terrain, from, to);
      length = fx.add(length, distance);
      cost = fx.add(cost, fx.mul(distance, this.terrain.routeWeightAt(to)));
    }
    const meanWeight = length === 0 ? ZERO : meanResistance(cost, length);
    return { blocked, path, meanWeight };
  }
}

/** Compute cost/length without scaling the entire long-route cost by ONE. That intermediate can
 * exceed the exact-integer range even though each step, the total and the resulting mean are safe.
 * The 16 fractional bits use only doubled remainders below twice the route's geometric length. */
function meanResistance(cost: Fixed, length: Fixed): Fixed {
  let whole = Math.trunc(cost / length);
  while (whole * length > cost) whole--;
  while ((whole + 1) * length <= cost) whole++;
  let remainder = cost - whole * length;
  let fraction = 0;
  for (let bit = 0; bit < 16; bit++) {
    remainder *= 2;
    fraction *= 2;
    if (remainder >= length) {
      remainder -= length;
      fraction++;
    }
  }
  return fx.add(fx.fromInt(whole), fx.mulInt(ULP, fraction));
}
