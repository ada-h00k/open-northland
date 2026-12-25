import type { NodeId, TerrainGraph, Traversal } from './terrain/index.js';

/**
 * Max nodes a stand-or-landing ring search visits before giving up, so a boxed-in settler or pile stays
 * put rather than searching the whole world. Authored: a search-cost guard covering roughly one screen
 * radius at the half-cell lattice's density, not a data-pinned value.
 */
export const STAND_SEARCH_CAP = 192;

/** What a {@link ringSearch} may expand through and what it may stop on. Both tests must be pure: the
 *  canonical pick assumes a node answers the same way whenever it is asked. */
export interface RingSearchProbe {
  /** Nodes the search expands through. Omit to expand through every node of the traversal class, blocked ones
   *  included. */
  readonly traverse?: (node: NodeId) => boolean;
  readonly accept: (node: NodeId) => boolean;
}

const TRAVERSE_ANY = (): boolean => true;

/**
 * The nearest accepted node to `from`, breadth-first over the graph's lattice neighbours of the traversal
 * class, in their canonical order, and bounded to `cap` visited nodes. The winner is the first accepted
 * node at the minimum ring distance in neighbour order, so reordering the expansion would move the
 * goldens. `cap` guards the outer loop, so a started ring always finishes. `from` is neither tested nor
 * returned and may be unwalkable, such as a click on water, since expansion starts from its traversable
 * neighbours.
 */
export function ringSearch(
  terrain: TerrainGraph,
  from: NodeId,
  cap: number,
  probe: RingSearchProbe,
  traversal: Traversal = 'land',
): NodeId | null {
  return new RingWalk(terrain, from, cap, probe, traversal).next();
}

/**
 * Up to `want` accepted nodes in {@link ringSearch}'s order, from one expansion: a batch that must not
 * share a node takes them in turn instead of searching again past every node it already holds.
 */
export function ringCollect(
  terrain: TerrainGraph,
  from: NodeId,
  cap: number,
  probe: RingSearchProbe,
  want: number,
  traversal: Traversal = 'land',
): NodeId[] {
  const found: NodeId[] = [];
  const rings = new RingWalk(terrain, from, cap, probe, traversal);
  while (found.length < want) {
    const node = rings.next();
    if (node === null) break;
    found.push(node);
  }
  return found;
}

/** The accepted nodes of a {@link ringSearch} one after another, each search going on where the last ended. */
export class RingWalk {
  private readonly traverse: (node: NodeId) => boolean;
  private readonly accept: (node: NodeId) => boolean;
  private readonly seen: Set<NodeId>;
  /** Holds every ring in turn; `ringStart` and `ringEnd` bound the ring being expanded. */
  private readonly queue: NodeId[];
  /** The neighbours of the node being expanded, the next one to look at and their number. */
  private readonly around: NodeId[] = [];
  private beside = 0;
  private count = 0;
  /** Whether the node being expanded lies on ground of the traversal class: only an untraversable start, a
   *  click on water, reaches out across ground no step crosses. */
  private stepping = false;
  /** The queue's next node to expand. */
  private at = 0;
  private ringEnd = 0;
  private visited = 0;

  constructor(
    private readonly terrain: TerrainGraph,
    from: NodeId,
    private readonly cap: number,
    probe: RingSearchProbe,
    private readonly traversal: Traversal = 'land',
  ) {
    this.traverse = probe.traverse ?? TRAVERSE_ANY;
    this.accept = probe.accept;
    this.seen = new Set<NodeId>([from]);
    this.queue = [from];
  }

  /** The next accepted node, or null when the last ring within the cap is done. */
  next(): NodeId | null {
    const { terrain, traversal, seen, queue, around } = this;
    for (;;) {
      while (this.beside < this.count) {
        const n = around[this.beside++] as NodeId;
        if (!terrain.traversable(n, traversal) || seen.has(n) || !this.traverse(n)) continue;
        if (this.stepping && !terrain.joined(queue[this.at - 1] as NodeId, n)) continue;
        seen.add(n);
        this.visited++;
        queue.push(n);
        if (this.accept(n)) return n;
      }
      if (this.at === this.ringEnd) {
        if (this.ringEnd === queue.length || this.visited >= this.cap) return null;
        this.ringEnd = queue.length;
      }
      const cell = queue[this.at++] as NodeId;
      this.stepping = terrain.traversable(cell, traversal);
      this.count = terrain.neighboursInto(cell, around);
      this.beside = 0;
    }
  }
}
