import { combatEnemyMask, EVERY_PLAYER, hostileMaskOf, hostilePlayerMasks } from '../../components/index.js';
import { stepCache } from '../../ecs/step-caches.js';
import type { Entity, World } from '../../ecs/world.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import {
  type CorridorBodies,
  CorridorRoutes,
  findPath,
  findPathUntil,
  isLongCorridorWalk,
  type NodeStops,
  POCKET_PROBE_MAX_EXPLORED,
  RACE_SLICE_EXPLORED,
  SealedPockets,
  type SearchStats,
} from '../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph, Traversal } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { buildingDoorwayNodes } from '../footprint/index.js';
import { ROUTE_REGION_POCKET_CAP, type RouteRegions, routeRegions } from '../footprint/route-regions.js';
import { structureGrounds } from '../footprint/structure-grounds.js';
import { type WalkBlockMask, walkBlockMask } from '../footprint/walk-block-mask.js';
import { type ForbiddenZoneView, ZonedBlocks } from '../forbidden-zone/index.js';
import { isValidNodeId } from '../spatial/nodes.js';
import { ChaseStands } from './chase-route.js';
import { ColliderWalkBlocks, type UnitWalkBlocks, unitWalkBlocks } from './collision/index.js';
import { GroupReachability } from './group-reachability.js';
import { GroupRoutes, type LiveRoutes, SHARED_ROUTE_MIN_NODES } from './group-routes.js';
import { MarchingMates } from './march/mates.js';
import { MarchPlanner } from './march/plan.js';

/** An unowned walker's place among the players' views. */
export const NO_PLAYER = -1;

/**
 * The forward settles after which a map-wide land search hands its walk to the corridor search. Authored
 * from a replay of two late sessions' walks: the 60 ghost walks under 16 columns that passed it kept their
 * route in the corridor, the dearest at a fifth of its settles.
 */
const CORRIDOR_HANDOVER_SETTLES = 2048;

/**
 * {@link CORRIDOR_HANDOVER_SETTLES} for a collider's walk long enough for the corridor to pay from its
 * first settle: past the pocket probes, which answer a goal bodies seal off or stand on. Authored.
 */
const LONG_WALK_HANDOVER_SETTLES = 512;

// An open route region stands in for the search's pocket probe, which it must therefore outgrow.
if (ROUTE_REGION_POCKET_CAP < POCKET_PROBE_MAX_EXPLORED) {
  throw new Error('the route region cap must cover the pocket probe');
}

/**
 * One world's request-serving state, emptied at each drain so no view or claim is read past its tick
 * (the last context stays referenced until the next drain). Kept per world so a routing tick
 * reuses its maps instead of minting them; the group helpers are built fresh, and only by a drain that
 * serves a group order.
 */
export class PathDrain {
  // Walk-block overlays, built lazily so only a tick that actually routes pays for them. The standing-unit
  // stamp applies only to a requester that itself collides: a ghost walks through bodies, and detouring it
  // would break the economy's exact node-coincidence walks. Only posts at war with the requester's player
  // block it; player -1 keys an unowned collider, which every post blocks.
  // `dynamic` is the mask's levelled view, which skips the per-read level check; each request levels it
  // once before reading it, since the previous request's writes may have moved the version.
  mask: WalkBlockMask | undefined;
  private dynamic: BlockOverlay | undefined;
  private units: UnitWalkBlocks | undefined;
  private regions: RouteRegions | undefined;
  private hostile: readonly number[] | undefined;
  private readonly bodiesByPlayer = new Map<number, ColliderWalkBlocks>();
  private readonly attackMoveBodiesByPlayer = new Map<number, ColliderWalkBlocks>();
  private readonly besideTargetsByPlayer = new Map<number, ColliderWalkBlocks>();
  private readonly attackMoveBesideTargetsByPlayer = new Map<number, ColliderWalkBlocks>();
  private readonly occupiedViews = new Map<BlockOverlay, BlockOverlay>();
  /** Goal stand-ins already handed out this tick, so two walkers aimed at one crowded node fan out to
   *  different free nodes instead of both claiming the same one. */
  readonly claimedStandIns = new Set<NodeId>();
  private groupRoutes: GroupRoutes | undefined;
  private groupReachability: GroupReachability | undefined;
  readonly spent: SearchStats = { explored: 0 };
  /** A meeting attempt's settles, added to {@link spent} only when the attempt answers its request. */
  private readonly attempt: SearchStats = { explored: 0 };
  /** The goal-side race slice of the request being served. */
  goalSlice = RACE_SLICE_EXPLORED;
  /** Each player's sealed goals, held across drains: a refusal is proved against the asking overlay. An
   *  attack-move plans for closed enemy gates, so its walls differ from an ordinary walk's. */
  private readonly pocketsByPlayer = new Map<number, SealedPockets>();
  private readonly attackMovePocketsByPlayer = new Map<number, SealedPockets>();
  /** The corridor search under the structure mask, held across drains with its cluster regions. */
  private corridors: CorridorRoutes | undefined;
  private chases: ChaseStands | undefined;
  /** Whether {@link chases} was begun for this drain. */
  private chasesBegun = false;
  private marches: MarchPlanner | undefined;
  private mates: MarchingMates | undefined;

  constructor(
    private readonly world: World,
    private ctx: SystemContext,
    private terrain: TerrainGraph,
  ) {}

  begin(ctx: SystemContext, terrain: TerrainGraph): void {
    this.ctx = ctx;
    if (terrain !== this.terrain) {
      this.pocketsByPlayer.clear();
      this.attackMovePocketsByPlayer.clear();
      this.marches = undefined;
    }
    this.terrain = terrain;
    this.reset();
  }

  /** The sealed goals `player`'s walkers found, -1 for an unowned walker's. */
  private pocketsOf(player: number, attackMoves: boolean): SealedPockets {
    const byPlayer = attackMoves ? this.attackMovePocketsByPlayer : this.pocketsByPlayer;
    let pockets = byPlayer.get(player);
    if (pockets === undefined) {
      pockets = new SealedPockets(this.terrain);
      byPlayer.set(player, pockets);
    }
    return pockets;
  }

  /** Drops every view and claim the drain built, so the next drain starts as a fresh one would. */
  reset(): void {
    this.spent.explored = 0;
    this.goalSlice = RACE_SLICE_EXPLORED;
    this.mask = undefined;
    this.dynamic = undefined;
    this.units = undefined;
    this.regions = undefined;
    this.hostile = undefined;
    // Only the filled ones: a long-lived map or set allocates a fresh table on every clear, in the old
    // generation, even when empty.
    if (this.bodiesByPlayer.size > 0) this.bodiesByPlayer.clear();
    if (this.attackMoveBodiesByPlayer.size > 0) this.attackMoveBodiesByPlayer.clear();
    if (this.besideTargetsByPlayer.size > 0) this.besideTargetsByPlayer.clear();
    if (this.occupiedViews.size > 0) this.occupiedViews.clear();
    if (this.attackMoveBesideTargetsByPlayer.size > 0) this.attackMoveBesideTargetsByPlayer.clear();
    if (this.claimedStandIns.size > 0) this.claimedStandIns.clear();
    this.chasesBegun = false;
    this.mates = undefined;
    this.groupRoutes = undefined;
    this.groupReachability = undefined;
  }

  dynamicOnly(): BlockOverlay {
    if (this.dynamic === undefined) {
      this.mask = walkBlockMask(this.world, this.ctx, this.terrain);
      this.dynamic = this.mask.levelled();
    }
    return this.dynamic;
  }

  /**
   * Whether the structures alone leave `goal` in a region too large for the search's pocket probe to
   * exhaust, which lets a search under exactly that overlay skip the probe. A label is a pure function
   * of terrain and overlay, so the settles the skip saves are the same on every client.
   */
  goalOutgrowsProbe(goal: NodeId): boolean {
    this.regions ??= routeRegions(this.world, this.ctx, this.terrain);
    return this.regions.outgrowsPocketCap(goal);
  }

  /**
   * Whether the structures alone prove `goal` out of reach from `start`: one of them sits in a sealed
   * pocket the other is outside. A proof under every overlay that only adds blocks to the structures,
   * such as a collider's standing bodies.
   */
  sealedApart(start: NodeId, goal: NodeId): boolean {
    this.regions ??= routeRegions(this.world, this.ctx, this.terrain);
    return this.regions.unroutable(start, goal);
  }

  /** Whether a body stands on `node`, the ones asking for a route this drain left out. */
  standsAnother(node: NodeId): boolean {
    return (this.unitBlocks().posts[node] ?? 0) > 0;
  }

  private unitBlocks(): UnitWalkBlocks {
    this.units ??= unitWalkBlocks(this.world, this.ctx.content, this.terrain);
    return this.units;
  }

  private hostileMasks(): readonly number[] {
    this.hostile ??= hostilePlayerMasks(this.world);
    return this.hostile;
  }

  blockedFor(player: number, structures: BlockOverlay, attackMoves: boolean): ColliderWalkBlocks {
    const views = attackMoves ? this.attackMoveBodiesByPlayer : this.bodiesByPlayer;
    let view = views.get(player);
    if (view === undefined) {
      view = new ColliderWalkBlocks(
        structures,
        this.unitBlocks(),
        hostileMaskOf(this.hostileMasks(), player),
      );
      views.set(player, view);
    }
    return view;
  }

  /** The bodies `player` cannot fight its way through: the hostile ones it does not fight itself, as a
   *  side that holds it an enemy it holds a friend, or one a lobby peace binds it to. */
  besideTargetsFor(player: number, structures: BlockOverlay, attackMoves: boolean): ColliderWalkBlocks {
    const views = attackMoves ? this.attackMoveBesideTargetsByPlayer : this.besideTargetsByPlayer;
    let view = views.get(player);
    if (view === undefined) {
      const passable = hostileMaskOf(this.hostileMasks(), player) & ~combatEnemyMask(this.world, player);
      view = new ColliderWalkBlocks(structures, this.unitBlocks(), passable);
      views.set(player, view);
    }
    return view;
  }

  /** Every post, whoever stands there: a walker passes its own side and its allies but never stops on them. */
  occupied(structures: BlockOverlay): BlockOverlay {
    let view = this.occupiedViews.get(structures);
    if (view === undefined) {
      view = new ColliderWalkBlocks(structures, this.unitBlocks(), EVERY_PLAYER);
      this.occupiedViews.set(structures, view);
    }
    return view;
  }

  /** The drain's chase routing, begun on its first chase. */
  chaseStands(requests: readonly Entity[]): ChaseStands {
    if (this.chases === undefined || this.chases.terrain !== this.terrain) {
      this.chases = new ChaseStands(this.terrain);
    }
    if (!this.chasesBegun) {
      this.chasesBegun = true;
      this.chases.begin({
        world: this.world,
        content: this.ctx.content,
        requests,
        standIns: this.claimedStandIns,
        doorways: buildingDoorwayNodes(this.world, this.ctx, this.terrain),
      });
    }
    return this.chases;
  }

  /** The soldiers already on the march, for the men of `requests` who set out after them. */
  marchingMates(requests: readonly Entity[]): MarchingMates {
    this.mates ??= new MarchingMates(this.world, this.ctx.content, requests);
    return this.mates;
  }

  /** Lays out the ways of men who march together, held across drains for its lanes over the terrain. */
  marchPlanner(): MarchPlanner {
    this.marches ??= new MarchPlanner(this.terrain);
    return this.marches;
  }

  /** Readies the group route cache for a group request under the mask's current version. */
  refreshGroup(): void {
    if (this.mask === undefined) return;
    this.groupRoutes ??= new GroupRoutes(this.terrain);
    this.groupRoutes.refresh(this.mask.version);
  }

  /**
   * A route for `e` from `start` to `goal` under `overlay`. A group member's is refused at once by a region
   * the group already found sealed, or searched, a searched answer kept for the rest of the group. A land
   * refusal is proved through the sealed goals of `player`'s march or walk.
   */
  routeUnder(
    overlay: BlockOverlay,
    start: NodeId,
    goal: NodeId,
    group: boolean,
    player: number,
    attackMoves: boolean,
    traversal: Traversal,
    goalOpen: boolean,
    liveRoutes?: LiveRoutes,
  ): NodeId[] | null {
    const { mask } = this;
    if (group && mask !== undefined) {
      this.groupReachability ??= new GroupReachability(this.terrain);
      if (this.groupReachability.unreachable(mask, overlay, start, goal)) return null;
    }
    const groupRoutes = group ? this.groupRoutes : undefined;
    // A member ends its search on the first shared route it settles a node of, on a walk long enough to
    // share: a short one costs little alone and would only gain a detour.
    const meets = groupRoutes !== undefined && farApart(this.terrain, start, goal);
    if (meets && liveRoutes !== undefined) groupRoutes.offerLive(overlay, liveRoutes);
    const walkers = liveRoutes?.key;
    const stops = meets ? (groupRoutes.meetingStops(overlay, goal, walkers) ?? undefined) : undefined;
    const pockets = this.pocketsOf(player, attackMoves);
    const path =
      stops === undefined || groupRoutes === undefined
        ? this.ownRoute(pockets, overlay, start, goal, traversal, goalOpen)
        : this.meetingRoute(groupRoutes, pockets, overlay, start, goal, traversal, goalOpen, stops, walkers);
    if (path !== null && groupRoutes !== undefined) groupRoutes.offer(overlay, path);
    if (path === null && group && mask !== undefined && !overlay.has(goal)) {
      this.groupReachability ??= new GroupReachability(this.terrain);
      this.groupReachability.rememberFailure(mask, overlay, start, goal);
    }
    return path;
  }

  /** The land route from `start` to `goal` round a forbidden zone, for a walk whose own way crosses it; null
   *  when zone and structures close every way round. */
  routeRound(zone: ForbiddenZoneView, overlay: BlockOverlay, start: NodeId, goal: NodeId): NodeId[] | null {
    this.dynamicOnly();
    if (this.mask !== undefined) {
      const { regions } = zone.grounds;
      const found = this.corridorsOver(this.mask).find(
        start,
        goal,
        this.spent,
        corridorBodiesOf(overlay),
        regions,
      );
      if (found !== null) return found === 'unreachable' ? null : found;
    }
    const blocks = new ZonedBlocks(overlay, zone.closedNodes);
    return findPath(this.terrain, start, goal, blocks, this.spent, 'land', this.goalSlice);
  }

  /**
   * A member's search ending on the first node of a shared route by `goal` it settles, followed from there.
   * A remembered sealed goal refuses that search at the plain search's charge, so a search that met a route
   * it then failed to follow off charges nothing: a sealed goal then costs its own search's settles alone
   * on every client, whether or not it remembers the seal.
   */
  private meetingRoute(
    groupRoutes: GroupRoutes,
    pockets: SealedPockets,
    overlay: BlockOverlay,
    start: NodeId,
    goal: NodeId,
    traversal: Traversal,
    goalOpen: boolean,
    stops: NodeStops,
    walkers: number | undefined,
  ): NodeId[] | null {
    const { attempt, spent } = this;
    attempt.explored = 0;
    const onto = resolvePath(
      pockets,
      start,
      goal,
      overlay,
      attempt,
      traversal,
      this.goalSlice,
      goalOpen,
      stops,
    );
    const met = onto !== null && onto.at(-1) !== goal;
    const answer = met ? groupRoutes.followMeeting(overlay, onto, goal, attempt, walkers) : onto;
    if (!met || answer !== null) {
      spent.explored += attempt.explored;
      return answer;
    }
    return this.ownRoute(pockets, overlay, start, goal, traversal, goalOpen);
  }

  /**
   * A request's own search to its goal. A long ghost walk takes the corridor at once. Any other land walk
   * under the structures, a collider's bodies included, starts map-wide, where a near goal or a small
   * sealed pocket answers in a few settles, and hands over to the corridor after
   * {@link CORRIDOR_HANDOVER_SETTLES}. The corridor's refusal is exact; with no verdict from it the
   * map-wide search runs to its end.
   */
  private ownRoute(
    pockets: SealedPockets,
    overlay: BlockOverlay,
    start: NodeId,
    goal: NodeId,
    traversal: Traversal,
    goalOpen: boolean,
  ): NodeId[] | null {
    const { spent, goalSlice } = this;
    const mask = this.corridorMaskUnder(overlay, start, goal, traversal);
    if (mask === null)
      return resolvePath(pockets, start, goal, overlay, spent, traversal, goalSlice, goalOpen);
    const long = isLongCorridorWalk(this.terrain, start, goal);
    const bodies = corridorBodiesOf(overlay);
    if (bodies === undefined && long) {
      const routed = this.corridorsOver(mask).find(start, goal, spent);
      if (routed !== null) return routed === 'unreachable' ? null : routed;
      return resolvePath(pockets, start, goal, overlay, spent, traversal, goalSlice, goalOpen);
    }
    // Not through the remembered pockets: what a client remembers must not move what a request charges.
    const near = findPathUntil(
      this.terrain,
      start,
      goal,
      overlay,
      spent,
      traversal,
      goalSlice,
      goalOpen,
      long ? LONG_WALK_HANDOVER_SETTLES : CORRIDOR_HANDOVER_SETTLES,
    );
    if (near !== 'aborted') return near;
    const handed = this.corridorsOver(mask).find(start, goal, spent, bodies);
    if (handed !== null) return handed === 'unreachable' ? null : handed;
    return resolvePath(pockets, start, goal, overlay, spent, traversal, goalSlice, goalOpen);
  }

  /**
   * The structure mask a land walk between two lattice nodes under `overlay` takes the corridor search
   * under, when `overlay` is that mask alone or with standing bodies beside it; null for any other walk.
   * A collider's bodies move without the cluster regions following, so the regions stay the mask's and
   * only the node search inside the corridor keeps off the bodies.
   */
  private corridorMaskUnder(
    overlay: BlockOverlay,
    start: NodeId,
    goal: NodeId,
    traversal: Traversal,
  ): WalkBlockMask | null {
    const { mask, terrain, dynamic } = this;
    if (mask === undefined || dynamic === undefined || traversal !== 'land') return null;
    if (overlay !== dynamic && !(overlay instanceof ColliderWalkBlocks && overlay.over(dynamic))) return null;
    if (!isValidNodeId(terrain, start) || !isValidNodeId(terrain, goal)) return null;
    return mask;
  }

  /** The corridor search under `mask`, made on the first search that runs it: its node-sized lanes cost a
   *  world whose walks all stay short nothing, and a route is a pure function of the terrain, the mask and
   *  the endpoints. */
  private corridorsOver(mask: WalkBlockMask): CorridorRoutes {
    let corridors = this.corridors;
    if (corridors === undefined || corridors.regions.mask !== mask) {
      const { regions } = structureGrounds(this.world, this.ctx, this.terrain);
      corridors = new CorridorRoutes(this.terrain, regions);
      this.corridors = corridors;
    }
    return corridors;
  }
}

/** The standing bodies `overlay` adds to the structures it is built over, for the corridor's node search. */
function corridorBodiesOf(overlay: BlockOverlay): CorridorBodies | undefined {
  return overlay instanceof ColliderWalkBlocks ? overlay.bodies() : undefined;
}

const drains = stepCache<World, PathDrain>();

export function pathDrainOf(world: World, ctx: SystemContext, terrain: TerrainGraph): PathDrain {
  let drain = drains.get(world);
  if (drain === undefined) {
    drain = new PathDrain(world, ctx, terrain);
    drains.set(world, drain);
  } else {
    drain.begin(ctx, terrain);
  }
  return drain;
}

/** Whether a walk from `start` to `goal` is long enough for a shared route to serve it. */
function farApart(terrain: TerrainGraph, start: NodeId, goal: NodeId): boolean {
  const columns = Math.abs(terrain.xOf(start) - terrain.xOf(goal));
  const rows = Math.abs(terrain.yOf(start) - terrain.yOf(goal));
  return columns + rows >= SHARED_ROUTE_MIN_NODES;
}

/** Run A* for a request, a land refusal through the sealed pockets; an off-grid `start` or `goal` reads as
 *  no route. */
function resolvePath(
  pockets: SealedPockets,
  start: number,
  goal: number,
  blocked: BlockOverlay,
  stats: SearchStats,
  traversal: Traversal,
  goalSlice: number,
  goalOpen: boolean,
  stopOn?: NodeStops,
): NodeId[] | null {
  const { terrain } = pockets;
  if (!isValidNodeId(terrain, start) || !isValidNodeId(terrain, goal)) return null;
  return traversal === 'land'
    ? pockets.findPath(start, goal, blocked, stats, goalSlice, goalOpen, stopOn)
    : findPath(terrain, start, goal, blocked, stats, traversal, goalSlice);
}
