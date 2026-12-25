import type { BlockOverlay } from './block-overlay.js';
import { RingWalk } from './ring-search.js';
import type { NodeId, TerrainGraph, Traversal } from './terrain/index.js';

/**
 * How many nodes {@link nearestUnblockedNode} visits around a blocked anchor before giving up.
 * Authored: a search-cost guard sized to ring several bodies deep around a crowded target, or to step a
 * click that landed on a footprint out to its walkable edge.
 */
export const NEAREST_NODE_SEARCH_CAP = 64;

const NO_NODES: ReadonlySet<NodeId> = new Set();
const ANY_NODE = (): boolean => true;

/** Scratch for `TerrainGraph.neighboursInto`, so a stand test allocates no neighbour array. */
const neighbourScratch: NodeId[] = [];

/**
 * Whether `node` keeps an exit: one lattice neighbour it is joined to that a mover of `traversal` may
 * stand on and `blocked` leaves open. Every stand a search returns must pass it, so nobody is parked in
 * a one-node nook between footprints. Exactly when the pathfinder has a step out of `node` under the
 * same overlay.
 */
export function hasOpenSide(
  terrain: TerrainGraph,
  node: NodeId,
  blocked: BlockOverlay,
  traversal: Traversal = 'land',
): boolean {
  const count = terrain.neighboursInto(node, neighbourScratch);
  for (let i = 0; i < count; i++) {
    const n = neighbourScratch[i] as NodeId;
    if (terrain.traversable(n, traversal) && !blocked.has(n) && terrain.joined(node, n)) return true;
  }
  return false;
}

export interface NearestUnblockedOptions {
  /** Nodes traversed but never returned, so two callers aiming at one crowded spot fan out. */
  readonly claimed?: ReadonlySet<NodeId> | undefined;
  /** Nodes traversed but never returned for any caller, such as building doorways. */
  readonly avoid?: ReadonlySet<NodeId> | undefined;
  /** When no open-sided node lies within the cap, return the nearest sealed one that passes the other
   *  tests instead of null. */
  readonly sealedFallback?: boolean;
  readonly cap?: number;
  readonly traversal?: Traversal;
  /** The walk blocks a landing must keep an {@link hasOpenSide} against, when `blocked` also holds
   *  standing units that will move off; defaults to `blocked`. */
  readonly walls?: BlockOverlay;
  /** A further test a returned node must pass, such as being reachable from a walker; traversed still. */
  readonly reachable?: (node: NodeId) => boolean;
}

/**
 * The nearest node to `from` that is neither walk-blocked (`blocked`), claimed nor avoided and keeps an
 * open side, bounded by `cap` (default {@link NEAREST_NODE_SEARCH_CAP}).
 *
 * The search traverses blocked nodes, leaving reachability to the follow-up A*, so the free node behind
 * a rank of bodies is a fine anchor.
 */
export function nearestUnblockedNode(
  terrain: TerrainGraph,
  from: NodeId,
  blocked: BlockOverlay,
  options: NearestUnblockedOptions = {},
): NodeId | null {
  return new UnblockedNodes(terrain, from, blocked, options).next();
}

/**
 * The nodes {@link nearestUnblockedNode} finds round `from` for one caller after another who each claim
 * theirs, from one walk of the rings. Between two of them `claimed` may gain nodes; nothing else may change.
 */
export class UnblockedNodes {
  private readonly claimed: ReadonlySet<NodeId>;
  private readonly walls: BlockOverlay;
  private readonly traversal: Traversal;
  private readonly rings: RingWalk;
  /** The nodes passed for want of an open side, nearest first, when the caller falls back on them. A mover
   *  that must leave a body, a vehicle route or a taken goal is better off on one than nowhere. */
  private readonly sealed: NodeId[] | null;
  private sealedAt = 0;

  constructor(
    private readonly terrain: TerrainGraph,
    from: NodeId,
    blocked: BlockOverlay,
    options: NearestUnblockedOptions,
  ) {
    const claimed = options.claimed ?? NO_NODES;
    const avoid = options.avoid ?? NO_NODES;
    const reachable = options.reachable ?? ANY_NODE;
    this.claimed = claimed;
    this.walls = options.walls ?? blocked;
    this.traversal = options.traversal ?? 'land';
    this.sealed = options.sealedFallback === true ? [] : null;
    const accept = (n: NodeId): boolean =>
      !blocked.has(n) && !claimed.has(n) && !avoid.has(n) && reachable(n);
    this.rings = new RingWalk(
      terrain,
      from,
      options.cap ?? NEAREST_NODE_SEARCH_CAP,
      { accept },
      this.traversal,
    );
  }

  next(): NodeId | null {
    const { terrain, walls, traversal, rings, sealed, claimed } = this;
    for (let node = rings.next(); node !== null; node = rings.next()) {
      if (hasOpenSide(terrain, node, walls, traversal)) return node;
      sealed?.push(node);
    }
    if (sealed === null) return null;
    while (this.sealedAt < sealed.length) {
      const node = sealed[this.sealedAt++] as NodeId;
      if (!claimed.has(node)) return node;
    }
    return null;
  }
}
