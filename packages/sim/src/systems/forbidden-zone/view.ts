import { ForbiddenZone } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { BlockLanes, BlockOverlay } from '../../nav/block-overlay.js';
import { cellXOfNode, cellYOfNode } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';

/** The label of a node the zone closes, and of one nobody walks on. */
const UNLABELLED = 0;
/** The exit of a node the zone leaves open, and of one no walk out starts from. */
const NO_EXIT = -1;

/** One player's forbidden zone over one terrain, as the walks of his people read it. */
export class ForbiddenZoneView {
  /** One byte per node, 1 where the zone closes it. */
  readonly closedNodes: Uint8Array;
  private labels: Int32Array | undefined;
  private exits: Int32Array | undefined;

  constructor(
    readonly terrain: TerrainGraph,
    readonly runs: readonly number[],
  ) {
    this.closedNodes = closedNodesOf(terrain, runs);
  }

  closes(node: NodeId): boolean {
    return this.closedNodes[node] === 1;
  }

  /**
   * Whether a walk from `from` may end on `to` without touching the zone: `to` lies outside it, and the
   * ground the zone leaves open joins the two. A node nobody walks on has no side to judge, and a walker
   * inside the zone may leave it any way. Approximation: structures are not read, so a wall that seals the
   * only way round is found by the route search.
   */
  mayWalk(from: NodeId, to: NodeId): boolean {
    if (this.closes(to)) return false;
    this.labels ??= openGroundLabels(this.terrain, this.closedNodes);
    const a = this.labels[from] as number;
    const b = this.labels[to] as number;
    return a === UNLABELLED || b === UNLABELLED || a === b;
  }

  /** The open node nearest `node`, a closed one, by the steps of the route search; null when its ground has
   *  none. Structures are not read. */
  exitFrom(node: NodeId): NodeId | null {
    this.exits ??= nearestOpenNodes(this.terrain, this.closedNodes);
    const exit = this.exits[node] as number;
    return exit === NO_EXIT ? null : (exit as NodeId);
  }

  /** Whether a walk over `nodes` steps into the zone; one that starts inside it is on its way out. */
  crossedBy(nodes: readonly NodeId[], from = 0): boolean {
    const first = nodes[from];
    if (first === undefined || this.closes(first)) return false;
    for (let i = from + 1; i < nodes.length; i++) if (this.closes(nodes[i] as NodeId)) return true;
    return false;
  }
}

/** A walk-block overlay with a forbidden zone's ground closed besides. */
export class ZonedBlocks implements BlockOverlay {
  readonly size: number;
  private readonly lanes: BlockLanes | undefined;

  constructor(
    private readonly inner: BlockOverlay,
    private readonly zone: ForbiddenZoneView,
  ) {
    // A view exists only for a painted zone, so it always blocks something.
    this.size = inner.size + 1;
    const lanes = inner.blockLanes?.();
    this.lanes =
      lanes === undefined || lanes.extra !== undefined ? undefined : { ...lanes, extra: zone.closedNodes };
  }

  has(node: NodeId): boolean {
    return this.zone.closes(node) || this.inner.has(node);
  }

  blockLanes(): BlockLanes | undefined {
    return this.lanes;
  }
}

interface ZoneViews {
  readonly membership: number;
  readonly values: number;
  readonly terrain: TerrainGraph;
  readonly byPlayer: ReadonlyMap<number, ForbiddenZoneView>;
}

/** Derived state, never hashed: each view is a pure function of its runs and the terrain. */
const viewsByWorld = new WeakMap<World, ZoneViews>();

/** `player`'s zone, or null while he has painted none. The view is one object until he paints again. */
export function forbiddenZoneOf(
  world: World,
  terrain: TerrainGraph,
  player: number,
): ForbiddenZoneView | null {
  const membership = world.componentGeneration(ForbiddenZone);
  const values = world.componentValueGeneration(ForbiddenZone);
  let held = viewsByWorld.get(world);
  if (held?.membership !== membership || held.values !== values || held.terrain !== terrain) {
    const byPlayer = new Map<number, ForbiddenZoneView>();
    for (const e of world.canonicalQuery(ForbiddenZone)) {
      const zone = world.get(e, ForbiddenZone);
      if (byPlayer.has(zone.player)) continue;
      const was = held?.terrain === terrain ? held.byPlayer.get(zone.player) : undefined;
      byPlayer.set(zone.player, was?.runs === zone.runs ? was : new ForbiddenZoneView(terrain, zone.runs));
    }
    held = { membership, values, terrain, byPlayer };
    viewsByWorld.set(world, held);
  }
  return held.byPlayer.get(player) ?? null;
}

/** Cells per map row of `terrain`'s half-cell lattice. */
export function cellsWide(terrain: TerrainGraph): number {
  return terrain.width >> 1;
}

export function cellsHigh(terrain: TerrainGraph): number {
  return terrain.height >> 1;
}

/** One byte per cell, 1 where `runs` cover it. */
export function cellsOfRuns(runs: readonly number[], cellCount: number): Uint8Array {
  const cells = new Uint8Array(cellCount);
  for (let i = 0; i < runs.length; i += 2) cells.fill(1, runs[i], runs[i + 1]);
  return cells;
}

/** The `start, end` runs of the cells set in `cells`, ascending and apart from one another. */
export function runsOfCells(cells: Uint8Array): number[] {
  const runs: number[] = [];
  let start = cells.indexOf(1);
  while (start >= 0) {
    const gap = cells.indexOf(0, start);
    const end = gap < 0 ? cells.length : gap;
    runs.push(start, end);
    start = cells.indexOf(1, end);
  }
  return runs;
}

function closedNodesOf(terrain: TerrainGraph, runs: readonly number[]): Uint8Array {
  const wide = cellsWide(terrain);
  const cells = cellsOfRuns(runs, wide * cellsHigh(terrain));
  const nodes = new Uint8Array(terrain.nodeCount);
  for (let y = 0; y < terrain.height; y++) {
    const row = cellYOfNode(y) * wide;
    for (let x = 0; x < terrain.width; x++) {
      const cx = cellXOfNode(x, y);
      // A node past the last cell's own belongs to no cell, so the zone never closes it.
      if (cx >= 0 && cx < wide && cells[row + cx] === 1) nodes[y * terrain.width + x] = 1;
    }
  }
  return nodes;
}

/** Labels from 1 up the separate grounds a walk reaches without entering `closed`, over the same steps the
 *  route search takes. */
function openGroundLabels(terrain: TerrainGraph, closed: Uint8Array): Int32Array {
  const labels = new Int32Array(terrain.nodeCount);
  const open: NodeId[] = [];
  const beside: NodeId[] = [];
  let label = UNLABELLED;
  for (let y = 0; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      const seed = terrain.nodeAt(x, y);
      if (labels[seed] !== UNLABELLED || closed[seed] === 1 || !terrain.isWalkable(seed)) continue;
      label++;
      labels[seed] = label;
      open.push(seed);
      for (let node = open.pop(); node !== undefined; node = open.pop()) {
        const count = terrain.walkableNeighboursInto(node, beside);
        for (let i = 0; i < count; i++) {
          const next = beside[i] as NodeId;
          if (labels[next] !== UNLABELLED || closed[next] === 1) continue;
          labels[next] = label;
          open.push(next);
        }
      }
    }
  }
  return labels;
}

/** Per closed node, the open node a breadth-first walk over the closed ground reaches first, rings started
 *  row by row. */
function nearestOpenNodes(terrain: TerrainGraph, closed: Uint8Array): Int32Array {
  const exits = new Int32Array(terrain.nodeCount).fill(NO_EXIT);
  const queue: NodeId[] = [];
  const beside: NodeId[] = [];
  const spread = (node: NodeId, exit: NodeId): void => {
    const count = terrain.walkableNeighboursInto(node, beside);
    for (let i = 0; i < count; i++) {
      const next = beside[i] as NodeId;
      if (closed[next] !== 1 || exits[next] !== NO_EXIT) continue;
      exits[next] = exit;
      queue.push(next);
    }
  };
  for (let y = 0; y < terrain.height; y++) {
    for (let x = 0; x < terrain.width; x++) {
      const node = terrain.nodeAt(x, y);
      if (closed[node] !== 1 && terrain.isWalkable(node)) spread(node, node);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head] as NodeId;
    spread(node, exits[node] as NodeId);
  }
  return exits;
}
