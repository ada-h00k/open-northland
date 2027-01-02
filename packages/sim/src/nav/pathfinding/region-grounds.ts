import type { NodeId } from '../terrain/index.js';
import { type ClusterRegions, NO_REGION } from './cluster-regions.js';

/** A stretch of open ground: every node that walks join. */
export interface Ground {
  readonly nodes: number;
  /** Every walk out of its regions was seen, so none leaves it: no cluster too fragmented to label lies
   *  beside it. */
  readonly whole: boolean;
}

/**
 * The stretches the regions of a {@link ClusterRegions} join up to, so that whether any walk leads from one
 * node to another is a lookup. A stretch is flooded over the regions' links on its first ask and again after
 * the regions moved; an answer is a pure function of the terrain and the regions' mask.
 */
export class RegionGrounds {
  private readonly byRegion = new Map<number, Ground>();
  private seenEpoch = -1;
  /** Scratch of {@link joins}: the stretches beside each of its nodes. */
  private readonly fromSides: Ground[] = [];
  private readonly toSides: Ground[] = [];
  private readonly beside: NodeId[] = [];

  constructor(readonly regions: ClusterRegions) {}

  /** A count that moves whenever an answer may have. */
  get epoch(): number {
    this.level();
    return this.seenEpoch;
  }

  /** The stretch a walker on `node` stands on; null for a node nobody stands on and one in a cluster too
   *  fragmented to label. */
  at(node: NodeId): Ground | null {
    this.level();
    return this.heldAt(node);
  }

  /** Whether some walk joins `from` and `to`, or null when the regions do not tell. A node nobody stands on,
   *  such as a trunk or a house, is joined to all the ground beside it. */
  joins(from: NodeId, to: NodeId): boolean | null {
    this.level();
    const a = this.heldAt(from);
    const b = this.heldAt(to);
    if (a !== null && b !== null) return joined(a, b);
    const froms = this.sidesOf(from, a, this.fromSides);
    const tos = this.sidesOf(to, b, this.toSides);
    let told: boolean | null = froms.length === 0 || tos.length === 0 ? null : false;
    for (const side of froms) {
      for (const other of tos) {
        const answer = joined(side, other);
        if (answer === true) return true;
        if (answer === null) told = null;
      }
    }
    return told;
  }

  private level(): void {
    const epoch = this.regions.refresh();
    if (epoch === this.seenEpoch) return;
    this.seenEpoch = epoch;
    this.byRegion.clear();
  }

  private heldAt(node: NodeId): Ground | null {
    const region = this.regions.regionOf(node);
    return region === NO_REGION ? null : (this.byRegion.get(region) ?? this.flood(region));
  }

  private sidesOf(node: NodeId, own: Ground | null, into: Ground[]): readonly Ground[] {
    into.length = 0;
    if (own !== null) {
      into.push(own);
      return into;
    }
    const count = this.regions.terrain.neighboursInto(node, this.beside);
    for (let i = 0; i < count; i++) {
      const side = this.heldAt(this.beside[i] as NodeId);
      if (side !== null && !into.includes(side)) into.push(side);
    }
    return into;
  }

  private flood(seed: number): Ground {
    const { regions, byRegion } = this;
    const ground = { nodes: 0, whole: true };
    const fragmentedLinks = regions.fragmentedLinks;
    const queue = [seed];
    byRegion.set(seed, ground);
    for (let head = 0; head < queue.length; head++) {
      const region = queue[head] as number;
      ground.nodes += regions.sizeOf(region);
      for (const next of regions.linksOf(region)) {
        if (byRegion.has(next)) continue;
        byRegion.set(next, ground);
        queue.push(next);
      }
    }
    ground.whole = regions.fragmentedLinks === fragmentedLinks;
    return ground;
  }
}

/** Whether a walk joins two stretches, null when neither's every way out was seen. */
function joined(a: Ground, b: Ground): boolean | null {
  if (a === b) return true;
  return a.whole || b.whole ? false : null;
}
