import { HEX_EDGE, HEX_EDGE_COUNT, oppositeHexEdge } from '@open-northland/data';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import { HALF_ROW_PX, NODE_STEP_PX } from '../../../nav/node-circle.js';
import { NO_READMITTED, type NodeId, StepGate, type TerrainGraph } from '../../../nav/terrain/index.js';

/** An odd row's shift to the east, in pixels. */
const ODD_ROW_PX = NODE_STEP_PX / 2;

/** The breadth one file walks in, in pixels: the two rows between the ranks of a military formation. */
export const FILE_PX = 2 * HALF_ROW_PX;

/** No local node: a closed edge, or a map node outside the strip. */
export const NO_LOCAL = -1;

/** A walker's steps from a node: the six lattice edges in their canonical order, then the column steps
 *  straight up and down, two rows in the time of one step. */
export const NORTH = 6;
export const SOUTH = 7;
export const STEP_KINDS = 8;

/** The local node of the guide's first node. */
const START = 0;

/** The first size of the per-node lanes, which grow together. */
const INITIAL_CAPACITY = 4096;

export function pixelX(hx: number, hy: number): number {
  return hx * NODE_STEP_PX + (hy & 1) * ODD_ROW_PX;
}

export function pixelY(hy: number): number {
  return hy * HALF_ROW_PX;
}

/** The length of a pixel offset, within 7% of the Euclidean one and in whole pixels. */
export function pixelLength(dx: number, dy: number): number {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return ax > ay ? ax + ((ay * 3) >> 3) : ay + ((ax * 3) >> 3);
}

/** How far a strip reaches from its guide. */
export interface StripReach {
  /** Pixels beside every node of the guide. */
  readonly beside: number;
  /** Lattice steps round the guide's first node, to take the whole gathered band in. */
  readonly start: number;
  /** Lattice steps round its last node, to take every member's place in. */
  readonly end: number;
}

/**
 * The open ground a marching band may use: every node within a few steps of the guide, the route its middle
 * would take, as a small graph of its own that the lanes are searched on. A node knows the guide node it was
 * reached from, its station.
 *
 * One instance is reused by every plan; what it holds is valid until the next {@link lay}.
 */
export class MarchStrip {
  /** Nodes in the strip. */
  count = 0;
  /** Guide nodes, the strip's stations: local nodes `0..stations-1`, in the guide's order. */
  stations = 0;
  /** Each local node's map node. */
  nodes = new Int32Array(INITIAL_CAPACITY);
  /** Where each of the {@link STEP_KINDS} steps leads from each local node, or {@link NO_LOCAL}. */
  steps = new Int32Array(INITIAL_CAPACITY * STEP_KINDS);
  /** The station of each local node. */
  station = new Int32Array(INITIAL_CAPACITY);
  private xs = new Int32Array(INITIAL_CAPACITY);
  private ys = new Int32Array(INITIAL_CAPACITY);
  /** The local node of each map node whose stamp is current. */
  private readonly localOf: Int32Array;
  private readonly stamps: Int32Array;
  private stamp = 0;
  private readonly gate = new StepGate();

  constructor(readonly terrain: TerrainGraph) {
    this.localOf = new Int32Array(terrain.nodeCount);
    this.stamps = new Int32Array(terrain.nodeCount);
  }

  /** The local node of `node`, or {@link NO_LOCAL} outside the strip. */
  local(node: NodeId): number {
    return this.stamps[node] === this.stamp ? (this.localOf[node] ?? NO_LOCAL) : NO_LOCAL;
  }

  nodeAt(local: number): NodeId {
    // The lane holds map nodes; a typed array only drops the brand.
    return (this.nodes[local] ?? 0) as NodeId;
  }

  /** The pixel position of a local node. */
  xAt(local: number): number {
    return this.xs[local] ?? 0;
  }
  yAt(local: number): number {
    return this.ys[local] ?? 0;
  }

  /** Lay the strip along `guide`, a lattice path open under `blocked`. */
  lay(guide: readonly NodeId[], blocked: BlockOverlay, reach: StripReach): void {
    const { terrain, gate } = this;
    this.stamp += 1;
    this.count = 0;
    this.stations = guide.length;
    terrain.resetGate(gate, 'land', blocked, NO_READMITTED);
    for (let i = 0; i < guide.length; i++) this.add(guide[i] as NodeId, i);
    this.grow(reach);
    this.joinColumns();
  }

  private add(node: NodeId, station: number): number {
    const local = this.count;
    if (local === this.nodes.length) this.enlarge();
    this.count += 1;
    this.stamps[node] = this.stamp;
    this.localOf[node] = local;
    this.nodes[local] = node;
    this.station[local] = station;
    this.steps.fill(NO_LOCAL, local * STEP_KINDS, (local + 1) * STEP_KINDS);
    const hy = this.terrain.yOf(node);
    this.xs[local] = pixelX(this.terrain.xOf(node), hy);
    this.ys[local] = pixelY(hy);
    return local;
  }

  private enlarge(): void {
    const grown = (lane: Int32Array): Int32Array<ArrayBuffer> => {
      const out = new Int32Array(lane.length * 2);
      out.set(lane);
      return out;
    };
    this.nodes = grown(this.nodes);
    this.steps = grown(this.steps);
    this.station = grown(this.station);
    this.xs = grown(this.xs);
    this.ys = grown(this.ys);
  }

  /**
   * Flood out from the guide one step at a time, each guide node joining the flood when as many steps are
   * left as it reaches, and note every node's neighbours. A node inherits the station of the one before it.
   */
  private grow(reach: StripReach): void {
    const { terrain, gate, stations } = this;
    const last = stations - 1;
    // A step covers no less than a row, so the flood beside the guide has run out within this many.
    const beside = Math.ceil(reach.beside / HALF_ROW_PX);
    const reachOf = (station: number): number => Math.max(beside, station === 0 ? reach.start : reach.end);
    const furthest = Math.max(beside, reach.start, reach.end);
    // A man may set out from a blocked node, beside an enemy, but nobody walks onto it.
    const startOpen = !gate.closes(this.nodeAt(START));
    let frontier: number[] = [];
    let next: number[] = [];
    for (let level = 0; level <= furthest; level++) {
      const left = furthest - level;
      if (reachOf(0) === left) frontier.push(0);
      if (beside === left) for (let i = 1; i < last; i++) frontier.push(i);
      if (last > 0 && reachOf(last) === left) frontier.push(last);
      for (const local of frontier) {
        const node = this.nodeAt(local);
        const from = this.station[local] ?? 0;
        const open = gate.lane[node] ?? 0;
        const offsets = terrain.stepOffsets(terrain.yOf(node));
        for (let edge = 0; edge < HEX_EDGE_COUNT; edge++) {
          if ((open & (1 << edge)) === 0) continue;
          const to = (node + (offsets[edge] ?? 0)) as NodeId;
          let known = this.local(to);
          if (known === NO_LOCAL) {
            if (level === furthest || gate.closes(to)) continue;
            if (from !== 0 && from !== last && this.pixelsFrom(from, to) > reach.beside) continue;
            known = this.add(to, from);
            next.push(known);
          }
          // Both ways at once: a node past this one's reach may join the strip later, from another.
          if (known !== START || startOpen) this.steps[local * STEP_KINDS + edge] = known;
          const back = oppositeHexEdge(edge);
          if ((local !== START || startOpen) && ((gate.lane[to] ?? 0) & (1 << back)) !== 0)
            this.steps[known * STEP_KINDS + back] = local;
        }
      }
      [frontier, next] = [next, frontier];
      next.length = 0;
    }
  }

  private pixelsFrom(station: number, node: NodeId): number {
    const hy = this.terrain.yOf(node);
    return pixelLength(
      pixelX(this.terrain.xOf(node), hy) - this.xAt(station),
      pixelY(hy) - this.yAt(station),
    );
  }

  /** Note where a column step leads: over either of the two nodes between, whichever is open. */
  private joinColumns(): void {
    const { steps } = this;
    const over = (local: number, first: number, second: number): number => {
      const middle = steps[local * STEP_KINDS + first] ?? NO_LOCAL;
      return middle === NO_LOCAL ? NO_LOCAL : (steps[middle * STEP_KINDS + second] ?? NO_LOCAL);
    };
    const { NORTH_WEST, NORTH_EAST, SOUTH_WEST, SOUTH_EAST } = HEX_EDGE;
    for (let local = 0; local < this.count; local++) {
      const at = local * STEP_KINDS;
      const north = over(local, NORTH_WEST, NORTH_EAST);
      const south = over(local, SOUTH_WEST, SOUTH_EAST);
      steps[at + NORTH] = north === NO_LOCAL ? over(local, NORTH_EAST, NORTH_WEST) : north;
      steps[at + SOUTH] = south === NO_LOCAL ? over(local, SOUTH_EAST, SOUTH_WEST) : south;
    }
  }

  /** The open node a column step from `local` passes over. */
  between(local: number, step: typeof NORTH | typeof SOUTH): number {
    const [first, second] =
      step === NORTH
        ? [HEX_EDGE.NORTH_WEST, HEX_EDGE.NORTH_EAST]
        : [HEX_EDGE.SOUTH_WEST, HEX_EDGE.SOUTH_EAST];
    const middle = this.steps[local * STEP_KINDS + first] ?? NO_LOCAL;
    if (middle !== NO_LOCAL && this.steps[middle * STEP_KINDS + second] !== NO_LOCAL) return middle;
    return this.steps[local * STEP_KINDS + second] ?? NO_LOCAL;
  }
}
