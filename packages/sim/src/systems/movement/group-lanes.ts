import { type Fixed, fx } from '../../core/fixed.js';
import type { BlockOverlay } from '../../nav/block-overlay.js';
import { nodeMarksOf } from '../../nav/pathfinding/index.js';
import { latticeDistanceTo, type NodeId, StepBuffer, type TerrainGraph } from '../../nav/terrain/index.js';

interface LaneStep {
  readonly node: NodeId;
  readonly x: number;
  readonly y: number;
  /** The edge's world length. */
  readonly cost: Fixed;
  readonly weight: Fixed;
}

/** Cheap, fully checked straight lanes over open ground, and the way off a shared route onto one. */
export class GroupLanes {
  private readonly steps = new StepBuffer();
  private readonly edges = new Map<BlockOverlay, Map<NodeId, readonly LaneStep[]>>();

  constructor(private readonly terrain: TerrainGraph) {}

  /** Routing calls this when the live footprint mask changes within the request drain. Body overlays
   * are held for that drain; these edge checks never survive into another tick. */
  reset(): void {
    this.edges.clear();
  }

  private edgesAt(blocked: BlockOverlay, node: NodeId): readonly LaneStep[] {
    let nodes = this.edges.get(blocked);
    if (nodes === undefined) {
      nodes = new Map();
      this.edges.set(blocked, nodes);
    }
    const held = nodes.get(node);
    if (held !== undefined) return held;
    this.terrain.stepsInto(node, blocked, this.steps);
    const edges = Array.from({ length: this.steps.length }, (_, index) => {
      const next = this.steps.nodeAt(index);
      return {
        node: next,
        x: this.terrain.xOf(next),
        y: this.terrain.yOf(next),
        cost: this.steps.costAt(index),
        weight: this.terrain.routeWeightAt(next),
      };
    });
    nodes.set(node, edges);
    return edges;
  }

  /** A shortest geometric lane, or null as soon as an obstacle requires a detour. Keeping each step
   * at or below the reference route's mean resistance preserves useful roads and avoids rough ground. */
  direct(blocked: BlockOverlay, start: NodeId, goal: NodeId, maxWeight: Fixed): NodeId[] | null {
    const { terrain } = this;
    if (!terrain.isWalkable(start) || !terrain.isWalkable(goal) || blocked.has(goal)) return null;
    const sx = terrain.xOf(start),
      sy = terrain.yOf(start);
    const gx = terrain.xOf(goal),
      gy = terrain.yOf(goal);
    const dx = gx - sx,
      dy = gy - sy;
    const path = [start];
    let at = start;
    while (at !== goal) {
      // A step stays on a shortest open-lattice walk exactly when its length and the open distance left
      // from its landing add up to the distance left from here.
      const remaining = latticeDistanceTo(terrain, gx, gy, at);
      let chosen: NodeId | undefined;
      let deviation = Number.POSITIVE_INFINITY;
      const steps = this.edgesAt(blocked, at);
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i] as LaneStep;
        if (step.weight > maxWeight) continue;
        if (fx.add(step.cost, latticeDistanceTo(terrain, gx, gy, step.node)) !== remaining) continue;
        const side = Math.abs((step.x - sx) * dy - (step.y - sy) * dx);
        if (side < deviation || (side === deviation && (chosen === undefined || step.node < chosen))) {
          chosen = step.node;
          deviation = side;
        }
      }
      if (chosen === undefined) return null;
      path.push(chosen);
      at = chosen;
    }
    return path;
  }

  /** Once past the obstacle, leave the shared lane towards the unit's own slot. Probing logarithmically
   * bounds the work; visibility need not be monotone because only a successfully checked lane is used. */
  departEarly(blocked: BlockOverlay, route: NodeId[], goal: NodeId, maxWeight: Fixed): NodeId[] {
    let low = 0,
      high = route.length - 1;
    let tail: NodeId[] | null = null;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      const node = route[middle];
      if (node === undefined) break;
      const candidate = this.direct(blocked, node, goal, maxWeight);
      if (candidate === null) low = middle;
      else {
        high = middle;
        tail = candidate;
      }
    }
    return tail === null ? route : this.stitch(route, tail, high + 1);
  }

  /** `prefix[0..end)` then `tail`. A connector may meet the corridor before its endpoint. Drop that loop
   * while preserving every legal edge; the cached corridor itself is never mutated. */
  private stitch(prefix: readonly NodeId[], tail: readonly NodeId[], end = prefix.length): NodeId[] {
    const marks = nodeMarksOf(this.terrain);
    const mark = marks.next();
    // The last index of each prefix node, as a node may repeat.
    for (let i = 0; i < end; i++) {
      const node = prefix[i];
      if (node === undefined) continue;
      marks.stamps[node] = mark;
      marks.values[node] = i;
    }
    let prefixEnd = end,
      tailStart = 0;
    for (let i = 0; i < tail.length; i++) {
      const node = tail[i];
      if (node === undefined || marks.stamps[node] !== mark) continue;
      prefixEnd = (marks.values[node] ?? 0) + 1;
      tailStart = i + 1;
    }
    const joined = prefix.slice(0, prefixEnd);
    for (let i = tailStart; i < tail.length; i++) {
      const node = tail[i];
      if (node !== undefined) joined.push(node);
    }
    return joined;
  }
}
