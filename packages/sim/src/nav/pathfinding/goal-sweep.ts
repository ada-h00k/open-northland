import { type Fixed, fx } from '../../core/fixed.js';
import type { BlockOverlay } from '../block-overlay.js';
import {
  NO_READMITTED,
  type NodeId,
  STEP_COSTS,
  STEP_ROWS,
  StepBuffer,
  StepGate,
  type TerrainGraph,
} from '../terrain/index.js';
import { doubledColumn } from './find-path.js';

/** The cost held for the goal itself, so that 0 reads as a node not reached. */
const GOAL_COST = 1;
/** The route factors a node's byte lane holds. */
const ROUTE_FACTORS = 256;
/** The cost range one bucket holds: the shortest step on the lightest ground, so no step stays within its
 *  own bucket and a bucket's costs are final once every cheaper one is settled. */
const BUCKET_COST = Math.min(...STEP_COSTS);
/** Buckets in the ring, enough to hold the dearest step ahead of the one being settled. */
const BUCKETS = Math.ceil((Math.max(...STEP_COSTS) * ROUTE_FACTORS) / BUCKET_COST) + 1;
/** The lattice edges per node, the bits of a step lane. */
const EDGE_COUNT = STEP_COSTS.length;

/**
 * The cheapest land routes to one goal from any number of starts, by one search outward from the goal that
 * goes on only as far as the farthest start asked about. A step costs what {@link findPath} charges for it,
 * but nothing is estimated, so a route is the cheapest there is. An answer is a pure function of the
 * terrain, the overlay, the goal and the start, whatever was asked before. `blocked` and the ground's route
 * factors must not change while the sweep is asked.
 */
export class GoalSweep {
  /** What the walk from each reached node to the goal costs, over {@link GOAL_COST}. */
  private readonly costs: Float64Array;
  /** The reached nodes by cost, a ring; a node reached again more cheaply is held twice. */
  private readonly buckets: number[][] = Array.from({ length: BUCKETS }, () => []);
  private readonly gate = new StepGate();
  private readonly steps = new StepBuffer();
  /** The bucket settled next; every cheaper cost is final. */
  private bucket = 0;
  private queued = 0;

  constructor(
    private readonly terrain: TerrainGraph,
    private readonly goal: NodeId,
    blocked: BlockOverlay,
  ) {
    this.costs = new Float64Array(terrain.nodeCount);
    terrain.resetGate(this.gate, 'land', blocked, NO_READMITTED);
    if (terrain.isWalkable(goal) && !this.gate.closes(goal)) this.reach(goal, GOAL_COST);
  }

  /**
   * The cheapest route from `start`, both ends included, or null when none leads to the goal. A start the
   * overlay closes may step off it, as in {@link findPath}. Of equally cheap ways on, each step takes the one
   * nearest the straight line from the start to the goal, so walkers side by side stay apart until their ways
   * really meet.
   */
  routeFrom(start: NodeId): NodeId[] | null {
    if (!this.settlesFrom(start)) return null;
    const route = [start];
    for (let node = start; node !== this.goal; ) {
      node = this.nextFrom(node, start);
      route.push(node);
    }
    return route;
  }

  /** Whether a walk from `start` reaches the goal, with every node such a walk crosses settled. */
  private settlesFrom(start: NodeId): boolean {
    if (!this.gate.closes(start)) return this.settle(start);
    const { terrain, steps } = this;
    terrain.stepsIntoAt(start, terrain.yOf(start), this.gate, steps);
    let reached = false;
    for (let i = 0; i < steps.length; i++) reached = this.settle(steps.nodeAt(i)) || reached;
    return reached;
  }

  private settle(node: NodeId): boolean {
    for (;;) {
      const cost = this.costs[node] ?? 0;
      if (cost !== 0 && cost < this.bucket * BUCKET_COST) return true;
      if (this.queued === 0) return false;
      this.settleBucket();
    }
  }

  private settleBucket(): void {
    const { terrain, costs, gate, bucket } = this;
    const factors = terrain.routeFactorLane('land');
    const nodes = this.buckets[bucket % BUCKETS] ?? [];
    for (let at = 0; at < nodes.length; at++) {
      const node = (nodes[at] ?? 0) as NodeId;
      const cost = costs[node] ?? 0;
      // Reached again more cheaply, and settled with an earlier bucket.
      if (cost < bucket * BUCKET_COST) continue;
      const open = gate.lane[node] ?? 0;
      const offsets = terrain.stepOffsets(terrain.yOf(node));
      // The walker steps the other way, onto this node, and pays for its ground.
      const factor = factors?.[node] ?? 1;
      for (let edge = 0; edge < EDGE_COUNT; edge++) {
        if ((open & (1 << edge)) === 0) continue;
        const next = node + (offsets[edge] ?? 0);
        const known = costs[next] ?? 0;
        const reached = cost + fx.mulInt((STEP_COSTS[edge] ?? 0) as Fixed, factor);
        if (known === 0 ? !gate.closes(next) : reached < known) this.reach(next, reached);
      }
    }
    this.queued -= nodes.length;
    nodes.length = 0;
    this.bucket += 1;
  }

  private reach(node: number, cost: number): void {
    this.costs[node] = cost;
    this.buckets[Math.floor(cost / BUCKET_COST) % BUCKETS]?.push(node);
    this.queued += 1;
  }

  /** The next node of the cheapest way on from `node`: of equals the one nearest the line from `start` to
   *  the goal, then the first in the canonical step order. */
  private nextFrom(node: NodeId, start: NodeId): NodeId {
    const { terrain, costs, gate, goal } = this;
    const factors = terrain.routeFactorLane('land');
    const width = terrain.width;
    const startY = terrain.yOf(start);
    const startX = doubledColumn(terrain.xOf(start), startY);
    const goalY = terrain.yOf(goal);
    const goalX = doubledColumn(terrain.xOf(goal), goalY);
    const y = terrain.yOf(node);
    const open = gate.lane[node] ?? 0;
    const offsets = terrain.stepOffsets(y);
    let best: NodeId | undefined;
    let bestCost = Number.POSITIVE_INFINITY;
    let bestDrift = 0;
    for (let edge = 0; edge < EDGE_COUNT; edge++) {
      if ((open & (1 << edge)) === 0) continue;
      const next = (node + (offsets[edge] ?? 0)) as NodeId;
      const onward = costs[next] ?? 0;
      if (onward === 0) continue;
      const cost = onward + fx.mulInt((STEP_COSTS[edge] ?? 0) as Fixed, factors?.[next] ?? 1);
      if (cost > bestCost) continue;
      const nextY = y + (STEP_ROWS[edge] ?? 0);
      const nextX = doubledColumn(next - nextY * width, nextY);
      const drift = Math.abs((nextX - startX) * (goalY - startY) - (nextY - startY) * (goalX - startX));
      if (cost === bestCost && drift >= bestDrift) continue;
      best = next;
      bestCost = cost;
      bestDrift = drift;
    }
    if (best === undefined) throw new Error(`the sweep reached node ${node} but no step leads on from it`);
    return best;
  }
}
