import type { ContentSet } from '@open-northland/data';
import { ForbiddenZone, isMachinePlayer } from '../../components/index.js';
import { stepCache } from '../../ecs/step-caches.js';
import type { World } from '../../ecs/world.js';
import type { BlockLanes, BlockOverlay } from '../../nav/block-overlay.js';
import {
  ClusterRegions,
  type FlipStampedBlocks,
  type Ground,
  RegionGrounds,
} from '../../nav/pathfinding/index.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import { structureGrounds } from '../footprint/structure-grounds.js';
import { type WalkBlockMask, walkBlockMask } from '../footprint/walk-block-mask.js';

/** The exit of a node nobody has to leave, and of one no walk out starts from. */
const NO_EXIT = -1;

/** The open nodes up to which ground the zone cuts off larger ground counts as its own: a hole the brush left,
 *  or a corner between the zone and a wood, holds no life of its own. Authored. */
const SCRAP_MAX_NODES = 512;

/** A count that {@link ForbiddenZoneView.level} never gives. */
const UNREAD = -1;

/** One player's forbidden zone over one terrain, as the walks of his people read it. Held for as long as he
 *  has one and repainted in place. */
export class ForbiddenZoneView {
  /** One byte per node, 1 where the zone closes it. */
  readonly closedNodes: Uint8Array;
  /** The open grounds the zone and the structures leave. */
  readonly grounds: RegionGrounds;
  /** Moves with every repainting. */
  revision = 0;
  private painted: readonly number[] = [];
  /** The {@link level} the two below were read at. */
  private largestLevel = UNREAD;
  private exitsLevel = UNREAD;
  /** By stretch of ground the structures leave: the open nodes of the largest the zone leaves of it. */
  private readonly largest = new Map<Ground, number>();
  /** Per node: {@link exitFrom}'s answer, and the nodes that have one. */
  private readonly exits: Int32Array;
  private readonly leavers: NodeId[] = [];
  private readonly beside: NodeId[] = [];

  constructor(
    readonly terrain: TerrainGraph,
    private readonly structures: WalkBlockMask,
    /** The open grounds the structures alone leave. */
    private readonly unzoned: RegionGrounds,
    runs: readonly number[],
  ) {
    this.closedNodes = new Uint8Array(terrain.nodeCount);
    this.exits = new Int32Array(terrain.nodeCount).fill(NO_EXIT);
    const blocks = new ZonedStructures(structures, this.closedNodes);
    this.grounds = new RegionGrounds(new ClusterRegions(terrain, blocks));
    this.repaint(runs);
  }

  get runs(): readonly number[] {
    return this.painted;
  }

  repaint(runs: readonly number[]): void {
    const { closedNodes } = this;
    const { regions } = this.grounds;
    const now = nodesOfRuns(runs, closedNodes.length);
    for (let node = 0 as NodeId; node < now.length; node++) {
      if (now[node] !== closedNodes[node]) regions.forget(node);
    }
    closedNodes.set(now);
    this.painted = runs;
    this.revision++;
  }

  closes(node: NodeId): boolean {
    return this.closedNodes[node] === 1;
  }

  /** Whether a man on `node` is to walk out: the zone closes it, or leaves it on a scrap of ground. */
  holds(node: NodeId): boolean {
    return this.closes(node) || this.isScrap(node);
  }

  /** Whether `node` lies on {@link SCRAP_MAX_NODES} or less of ground that the zone cuts off larger ground. */
  isScrap(node: NodeId): boolean {
    const ground = this.grounds.at(node);
    if (ground === null || !ground.whole || ground.nodes > SCRAP_MAX_NODES) return false;
    const unzoned = this.unzoned.at(node);
    if (unzoned === null || unzoned.nodes <= ground.nodes) return false;
    return (this.largestOf(unzoned) ?? 0) > ground.nodes;
  }

  /**
   * Whether a walk from `from` may end on `to` without touching the zone: some way round it and every
   * structure joins the two. One the zone holds may go to any open ground but a scrap, and anywhere at all
   * where no way leads out of it. True where the grounds do not tell, and the route search finds out.
   */
  mayWalk(from: NodeId, to: NodeId): boolean {
    if (this.closes(to)) return this.closes(from) && this.exitFrom(from) === null;
    if (this.holds(from)) return !this.isScrap(to);
    return this.grounds.joins(from, to) !== false;
  }

  /** Whether the zone is what keeps a walk from `from` off `to`, where the structures alone would not. */
  keepsFrom(from: NodeId, to: NodeId): boolean {
    return !this.mayWalk(from, to) && this.joinsUnzoned(from, to);
  }

  /** Whether the structures alone leave a way from `from` to `to`, through the zone or not. */
  joinsUnzoned(from: NodeId, to: NodeId): boolean {
    return this.unzoned.joins(from, to) !== false;
  }

  /** The free node the zone does not hold that is nearest `node`, one it does, by the steps of the route
   *  search; null when structures and water leave no way to any. */
  exitFrom(node: NodeId): NodeId | null {
    const level = this.level();
    if (this.exitsLevel !== level) {
      this.exitsLevel = level;
      this.findExits();
    }
    const exit = this.exits[node] as number;
    return exit === NO_EXIT ? null : (exit as NodeId);
  }

  /** A count that moves whenever the zone or a structure has: each of its parts only grows. */
  private level(): number {
    return this.revision + this.grounds.epoch + this.unzoned.epoch;
  }

  private largestOf(unzoned: Ground): number | undefined {
    const level = this.level();
    if (this.largestLevel !== level) {
      this.largestLevel = level;
      this.measureGrounds();
    }
    return this.largest.get(unzoned);
  }

  /** Any ground the zone cuts off another borders on a node it closes. */
  private measureGrounds(): void {
    const { largest, grounds, unzoned } = this;
    largest.clear();
    this.eachBorder((_, open) => {
      const ground = grounds.at(open);
      const stretch = unzoned.at(open);
      if (ground === null || stretch === null) return false;
      const nodes = ground.whole ? ground.nodes : Number.POSITIVE_INFINITY;
      if (nodes > (largest.get(stretch) ?? 0)) largest.set(stretch, nodes);
      return false;
    });
  }

  /** Breadth-first from the nodes beside the ground to leave for, started row by row. A man on a blocked node
   *  steps off it, but nobody walks across one. */
  private findExits(): void {
    const { terrain, structures, exits, leavers, beside } = this;
    for (const node of leavers) exits[node] = NO_EXIT;
    leavers.length = 0;
    const blocked: NodeId[] = [];
    const reach = (node: NodeId, exit: number): void => {
      exits[node] = exit;
      (structures.has(node) ? blocked : leavers).push(node);
    };
    this.eachBorder((node, open) => {
      if (this.isScrap(open)) return false;
      reach(node, open);
      return true;
    });
    for (let head = 0; head < leavers.length; head++) {
      const node = leavers[head] as NodeId;
      const count = terrain.walkableNeighboursInto(node, beside);
      for (let k = 0; k < count; k++) {
        const next = beside[k] as NodeId;
        if (exits[next] === NO_EXIT && this.holds(next)) reach(next, exits[node] as number);
      }
    }
    for (let head = 0; head < blocked.length; head++) {
      const node = blocked[head] as NodeId;
      const count = terrain.walkableNeighboursInto(node, beside);
      for (let k = 0; k < count; k++) {
        const next = beside[k] as NodeId;
        if (exits[next] === NO_EXIT && this.closes(next) && structures.has(next))
          reach(next, exits[node] as number);
      }
    }
    for (const node of blocked) leavers.push(node);
  }

  /** Visit each closed node with each free node beside it that the zone leaves open, row by row, until `visit`
   *  is done with the closed one. */
  private eachBorder(visit: (closed: NodeId, open: NodeId) => boolean): void {
    const { terrain, structures, painted } = this;
    const beside: NodeId[] = [];
    for (let i = 0; i < painted.length; i += 2) {
      for (let node = painted[i] as NodeId; node < (painted[i + 1] as number); node++) {
        if (!terrain.isWalkable(node)) continue;
        const count = terrain.walkableNeighboursInto(node, beside);
        for (let k = 0; k < count; k++) {
          const open = beside[k] as NodeId;
          if (!this.closes(open) && !structures.has(open) && visit(node, open)) break;
        }
      }
    }
  }

  /** Whether a walk over `nodes` from index `from` steps into the zone; one that starts inside it may walk
   *  out first. */
  crossedBy(nodes: readonly NodeId[], from: number): boolean {
    let at = from;
    while (at < nodes.length && this.closes(nodes[at] as NodeId)) at++;
    return this.closesAfter(nodes, at);
  }

  /** Whether the zone closes a node of `nodes` past index `from`. */
  closesAfter(nodes: readonly NodeId[], from: number): boolean {
    for (let i = from + 1; i < nodes.length; i++) if (this.closes(nodes[i] as NodeId)) return true;
    return false;
  }
}

/** The structure mask with a forbidden zone's ground closed besides, in the lanes' `extra`. */
class ZonedStructures implements FlipStampedBlocks {
  private readonly lanes: BlockLanes;

  constructor(
    private readonly structures: WalkBlockMask,
    private readonly closed: Uint8Array,
  ) {
    this.lanes = { ...structures.blockLanes(), extra: closed };
  }

  has(node: NodeId): boolean {
    return this.closed[node] === 1 || this.structures.has(node);
  }

  /** A zone always closes some node. */
  get size(): number {
    return this.structures.size + 1;
  }

  get version(): number {
    return this.structures.version;
  }

  flippedSince(...asked: Parameters<WalkBlockMask['flippedSince']>): boolean {
    return this.structures.flippedSince(...asked);
  }

  blockLanes(): BlockLanes {
    this.structures.catchUp();
    return this.lanes;
  }
}

/** A walk-block overlay, bodies and all, with a forbidden zone's ground closed besides. */
export class ZonedBlocks implements BlockOverlay {
  readonly size: number;
  private readonly lanes: BlockLanes | undefined;

  constructor(
    private readonly inner: BlockOverlay,
    private readonly closed: Uint8Array,
  ) {
    // A zone always closes some node.
    this.size = inner.size + 1;
    const lanes = inner.blockLanes?.();
    this.lanes = lanes === undefined || lanes.extra !== undefined ? undefined : { ...lanes, extra: closed };
  }

  has(node: NodeId): boolean {
    return this.closed[node] === 1 || this.inner.has(node);
  }

  blockLanes(): BlockLanes | undefined {
    return this.lanes;
  }
}

interface ZoneViews {
  readonly terrain: TerrainGraph;
  readonly byPlayer: Map<number, ForbiddenZoneView>;
  membership: number;
  values: number;
}

/** Derived state, never hashed: each view is a pure function of its runs, the terrain and the structures. */
const viewsByWorld = stepCache<World, ZoneViews>();

/** `player`'s zone, or null while he has painted none. One a computer plays for has none either: it cannot
 *  lift what he painted, which holds again once he is back. */
export function forbiddenZoneOf(
  world: World,
  content: ContentSet,
  terrain: TerrainGraph,
  player: number,
): ForbiddenZoneView | null {
  const membership = world.componentGeneration(ForbiddenZone);
  const values = world.componentValueGeneration(ForbiddenZone);
  let held = viewsByWorld.get(world);
  if (held?.terrain !== terrain) {
    held = { terrain, byPlayer: new Map(), membership: -1, values: -1 };
    viewsByWorld.set(world, held);
    world.registerCacheVerifier('forbiddenZones', () =>
      [...(viewsByWorld.get(world)?.byPlayer.values() ?? [])].flatMap((view) =>
        view.grounds.regions.verify(),
      ),
    );
  }
  if (held.membership !== membership || held.values !== values) {
    held.membership = membership;
    held.values = values;
    takeZones(world, content, held);
  }
  const view = held.byPlayer.get(player);
  return view === undefined || isMachinePlayer(world, player) ? null : view;
}

/** Bring the held views in line with the zones painted now. */
function takeZones(world: World, content: ContentSet, held: ZoneViews): void {
  const { terrain, byPlayer } = held;
  const painted = new Set<number>();
  for (const e of world.canonicalQuery(ForbiddenZone)) {
    const { player, runs } = world.get(e, ForbiddenZone);
    if (painted.has(player)) continue;
    painted.add(player);
    const view = byPlayer.get(player);
    if (view === undefined) {
      const structures = walkBlockMask(world, { content }, terrain);
      const unzoned = structureGrounds(world, { content }, terrain);
      byPlayer.set(player, new ForbiddenZoneView(terrain, structures, unzoned, runs));
    } else if (view.runs !== runs) view.repaint(runs);
  }
  for (const player of [...byPlayer.keys()]) if (!painted.has(player)) byPlayer.delete(player);
}

/** One byte per node, 1 where `runs` cover it. */
export function nodesOfRuns(runs: readonly number[], nodeCount: number): Uint8Array {
  const nodes = new Uint8Array(nodeCount);
  for (let i = 0; i < runs.length; i += 2) nodes.fill(1, runs[i], runs[i + 1]);
  return nodes;
}

/** The `start, end` runs of the nodes set in `nodes`, ascending and apart from one another. */
export function runsOfNodes(nodes: Uint8Array): number[] {
  const runs: number[] = [];
  let start = nodes.indexOf(1);
  while (start >= 0) {
    const gap = nodes.indexOf(0, start);
    const end = gap < 0 ? nodes.length : gap;
    runs.push(start, end);
    start = nodes.indexOf(1, end);
  }
  return runs;
}
