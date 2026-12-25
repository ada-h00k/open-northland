import { HEX_EDGE, HEX_EDGE_COUNT } from '@open-northland/data';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import { DEFAULT_NODE_ROUGHNESS } from '../../../nav/terrain/index.js';
import { type MarchStrip, NO_LOCAL, NORTH, pixelLength, SOUTH, STEP_KINDS } from './strip.js';

/** What a step costs besides the ground, in halves of its ticks: a step takes twice the resistance and
 *  about four ticks more for a man on foot with his gear (`walkStepTicks`). */
const STEP_BASE = 2;
/** The scale of a step's cost, so that the penalties below can be fractions of one; a step over grass
 *  is 16. Every step takes the same time, however far it leads. */
const STEP_SCALE = 4;
/** The resistance of sand and trodden earth, which a lane counts as plain land: a band does not part round a
 *  track through a wood for the two ticks a step on it takes longer. Authored. */
const SAND_ROUGHNESS = 3;

/** What walking over a node costs besides its ground when others walk over it too: by the first of them,
 *  by each one more, and at most. */
export interface SharedCost {
  readonly first: number;
  readonly more: number;
  readonly most: number;
}

/** What a lane pays for a node that earlier lanes of its band walk, and for one beside such a lane. Authored:
 *  sharing a lane is worth a detour of three eighths of its length, walking shoulder to shoulder an eighth of
 *  it. More, and the men on a flank go a long way round to keep their lanes to themselves, and arrive late.
 *  It keeps growing with every lane, which fills the rows of a bridge evenly. */
const LANE_SHARED: SharedCost = { first: 6, more: 3, most: 40 };
const BESIDE_ACROSS_ROWS = 2;
const BESIDE_ALONG_ROW = 1;
/** How far off its straight line, in pixels, a walk may stray rather than turn. Authored: on a slant between
 *  two directions of the lattice a man walks legs of several steps instead of turning at every one. */
const STRAY_PX = 57;
/** What walking through a friend who stands on a node costs: worth a step round him, not a long way. Authored. */
const STANDING_FRIEND = 10;

/** More than any step costs with every penalty at its most, 120 on the roughest ground a map may hold
 *  (`ROUGHNESS_MAX`); a power of two. */
const BUCKETS = 256;
const BUCKET_MASK = BUCKETS - 1;

const UNREACHED = 0x7fffffff;
const NONE = -1;

/** The step kinds clockwise from east, and each kind's place in that round. */
const CLOCKWISE: readonly number[] = [
  HEX_EDGE.EAST,
  HEX_EDGE.SOUTH_EAST,
  SOUTH,
  HEX_EDGE.SOUTH_WEST,
  HEX_EDGE.WEST,
  HEX_EDGE.NORTH_WEST,
  NORTH,
  HEX_EDGE.NORTH_EAST,
];
const CLOCK_OF: Int32Array = Int32Array.from({ length: STEP_KINDS }, (_, step) => CLOCKWISE.indexOf(step));

/**
 * The lanes of one marching band over a {@link MarchStrip}, searched one after another. Every lane is a
 * quickest way to its goal, where a node an earlier lane uses costs more. The band so walks as many abreast
 * as the ground takes, draws together where it narrows and spreads again behind. Authored.
 */
export class MarchLanes {
  /** The cost to the goal of the last search, exact where {@link settled}. */
  private cost = new Int32Array(0);
  private settled = new Uint8Array(0);
  /** What walking over a settled node costs, its ground and penalties together. */
  private entry = new Int32Array(0);
  /** The step cost of each node's ground. */
  private ground = new Uint8Array(0);
  /** What the lanes laid so far make each node cost more, for the lanes over it and the ones beside it. */
  private shared = new Uint8Array(0);
  private beside = new Uint8Array(0);
  /** The steps of each node on a quickest way, one bit each, 0 where not yet asked. */
  private ways = new Uint8Array(0);
  /** Doubly linked bucket lists of the open nodes. */
  private readonly head = new Int32Array(BUCKETS);
  private after = new Int32Array(0);
  private before = new Int32Array(0);
  private marked = new Int32Array(0);
  private mark = 0;

  constructor(private readonly strip: MarchStrip) {}

  /** Start the lanes of a freshly laid strip, with friends standing on the nodes of `occupied`, if any. */
  begin(occupied: BlockOverlay | undefined): void {
    const { strip } = this;
    const { count, terrain } = strip;
    if (this.cost.length < count) {
      const size = strip.nodes.length;
      this.cost = new Int32Array(size);
      this.settled = new Uint8Array(size);
      this.entry = new Int32Array(size);
      this.ground = new Uint8Array(size);
      this.shared = new Uint8Array(size);
      this.beside = new Uint8Array(size);
      this.ways = new Uint8Array(size);
      this.after = new Int32Array(size);
      this.before = new Int32Array(size);
      this.marked = new Int32Array(size);
      this.mark = 0;
    }
    this.shared.fill(0, 0, count);
    this.beside.fill(0, 0, count);
    const resistances = terrain.walkableResistances();
    for (let local = 0; local < count; local++) {
      const resistance = resistances[strip.nodes[local] ?? 0] ?? 0;
      const counted = resistance === SAND_ROUGHNESS ? DEFAULT_NODE_ROUGHNESS : resistance;
      const step = (counted + STEP_BASE) * STEP_SCALE;
      this.ground[local] = occupied?.has(strip.nodeAt(local)) === true ? step + STANDING_FRIEND : step;
    }
  }

  /** Settle the cost to `goal` of every node of `starts` and all nodes nearer it. */
  search(goal: number, starts: readonly number[]): void {
    const { strip, cost, settled, entry, ground, shared, beside, head, after, before, marked } = this;
    const { count, steps } = strip;
    this.mark += 1;
    const wanted = this.mark;
    let waiting = 0;
    for (const start of starts) {
      if (marked[start] === wanted) continue;
      marked[start] = wanted;
      waiting += 1;
    }
    cost.fill(UNREACHED, 0, count);
    settled.fill(0, 0, count);
    this.ways.fill(0, 0, count);
    this.met.clear();
    head.fill(NONE);
    cost[goal] = 0;
    this.goal = goal;
    head[0] = goal;
    after[goal] = NONE;
    before[goal] = NONE;
    let open = 1;
    for (let at = 0; open > 0; ) {
      const node = head[at & BUCKET_MASK] ?? NONE;
      if (node === NONE) {
        at += 1;
        continue;
      }
      const next = after[node] ?? NONE;
      head[at & BUCKET_MASK] = next;
      if (next !== NONE) before[next] = NONE;
      open -= 1;
      settled[node] = 1;
      const enter = (ground[node] ?? 0) + (shared[node] ?? 0) + (beside[node] ?? 0);
      entry[node] = enter;
      if (marked[node] === wanted) {
        waiting -= 1;
        if (waiting === 0) return;
      }
      const whole = at + enter;
      const bucket = whole & BUCKET_MASK;
      const row = node * STEP_KINDS;
      for (let step = 0; step < STEP_KINDS; step++) {
        const from = steps[row + step] ?? NO_LOCAL;
        if (from === NO_LOCAL || settled[from] === 1) continue;
        const known = cost[from] ?? UNREACHED;
        if (whole >= known) continue;
        if (known !== UNREACHED) {
          const a = after[from] ?? NONE;
          const b = before[from] ?? NONE;
          if (b === NONE) head[known & BUCKET_MASK] = a;
          else after[b] = a;
          if (a !== NONE) before[a] = b;
        } else open += 1;
        cost[from] = whole;
        const first = head[bucket] ?? NONE;
        after[from] = first;
        before[from] = NONE;
        if (first !== NONE) before[first] = from;
        head[bucket] = from;
      }
    }
  }

  /** Whether the last search reached `local`. */
  reached(local: number): boolean {
    return this.settled[local] === 1;
  }

  /** The cost from `local` to the goal of the last search. */
  costOf(local: number): number {
    return this.cost[local] ?? UNREACHED;
  }

  /**
   * The straightest of the quickest walks from `from` to the last search's goal, as local nodes joined by
   * lattice edges. On open ground a whole parallelogram of walks takes the same time: the ones hugging its
   * left and right side meet where every walk must pass, and between two such nodes the walk keeps near their
   * straight line with few turns.
   */
  walk(from: number): number[] {
    const { marked, met } = this;
    const left: Hugging = { path: [from], heading: NONE };
    const right: Hugging = { path: [from], heading: NONE };
    // From a node an earlier walk had to pass, that walk goes on for this one too.
    while (!met.has(endOf(left)) || endOf(left) !== endOf(right)) {
      const further = this.costOf(endOf(left)) > this.costOf(endOf(right)) ? left : right;
      if (this.costOf(endOf(further)) === 0 || !this.hug(further, further === left ? -1 : 1)) break;
    }
    this.mark += 1;
    for (const node of left.path) marked[node] = this.mark;
    const path = [from];
    const joints: number[] = [];
    this.heading = NONE;
    let at = from;
    for (let i = 1; i < right.path.length; i++) {
      const through = right.path[i];
      if (through === undefined || marked[through] !== this.mark) continue;
      at = this.straight(at, through, path);
      joints.push(path.length - 1);
    }
    // A column step may cross the last of them without setting foot on it.
    if (!met.has(at)) at = this.straight(at, this.goal, path);
    const earlier = met.get(at);
    if (earlier !== undefined)
      for (let i = earlier.at + 1; i < earlier.path.length; i++) path.push(earlier.path[i] ?? at);
    for (const joint of joints) {
      const node = path[joint] ?? at;
      if (!met.has(node)) met.set(node, { path, at: joint });
    }
    return path;
  }

  /** The goal of the last search. */
  private goal = NO_LOCAL;
  /** The nodes the walks of the last search had to pass, each with a walk through it and its place there. */
  private readonly met = new Map<number, { readonly path: readonly number[]; readonly at: number }>();

  /** The step the walk under way took last. */
  private heading = NONE;

  /** The quickest steps of a settled node, one bit each. */
  private waysFrom(node: number): number {
    const known = this.ways[node] ?? 0;
    if (known !== 0) return known;
    const { cost, settled, entry } = this;
    const { steps } = this.strip;
    const whole = cost[node] ?? 0;
    let ways = 0;
    for (let step = 0; step < STEP_KINDS; step++) {
      const to = steps[node * STEP_KINDS + step] ?? NO_LOCAL;
      if (to === NO_LOCAL || settled[to] !== 1) continue;
      if ((cost[to] ?? 0) + (entry[to] ?? 0) === whole) ways |= 1 << step;
    }
    this.ways[node] = ways;
    return ways;
  }

  /** Take the quickest walk that keeps furthest to one side, -1 for the left and 1 for the right, on to the
   *  next node an earlier walk had to pass, or to the goal. False when no step leads on. */
  private hug(walk: Hugging, side: -1 | 1): boolean {
    const { steps } = this.strip;
    let at = endOf(walk);
    do {
      const ways = this.waysFrom(at);
      if (ways === 0) return false;
      if (walk.heading === NONE) walk.heading = middleClock(ways);
      let best = NONE;
      let bestTurn = 0;
      for (let step = 0; step < STEP_KINDS; step++) {
        if ((ways & (1 << step)) === 0) continue;
        // Turns count clockwise from straight back round to straight back, so ahead sits in the middle.
        const turn = ((CLOCK_OF[step] ?? 0) - walk.heading + STEP_KINDS + STEP_KINDS / 2) % STEP_KINDS;
        if (best === NONE || (turn - bestTurn) * side > 0) {
          best = step;
          bestTurn = turn;
        }
      }
      walk.heading = CLOCK_OF[best] ?? 0;
      at = steps[at * STEP_KINDS + best] ?? NO_LOCAL;
      walk.path.push(at);
    } while (this.costOf(at) > 0 && !this.met.has(at));
    return true;
  }

  /** Walk quickest steps from `from` to `to` onto `path`: on in one direction until it strays from the line
   *  between them ({@link STRAY_PX}), then back towards the line and across it. */
  private straight(from: number, to: number, path: number[]): number {
    const { strip } = this;
    const { steps } = strip;
    const x0 = strip.xAt(from);
    const y0 = strip.yAt(from);
    const lineX = strip.xAt(to) - x0;
    const lineY = strip.yAt(to) - y0;
    const stray = STRAY_PX * pixelLength(lineX, lineY);
    const end = this.cost[to] ?? 0;
    let at = from;
    while (at !== to && (this.cost[at] ?? 0) > end) {
      const ways = this.waysFrom(at);
      let best = NONE;
      let bestOff = Number.POSITIVE_INFINITY;
      for (let step = 0; step < STEP_KINDS; step++) {
        if ((ways & (1 << step)) === 0) continue;
        const next = steps[at * STEP_KINDS + step] ?? NO_LOCAL;
        const off = Math.abs((strip.xAt(next) - x0) * lineY - (strip.yAt(next) - y0) * lineX);
        if (step === this.heading && off <= stray) {
          best = step;
          break;
        }
        if (off < bestOff) {
          best = step;
          bestOff = off;
        }
      }
      if (best === NONE) return at;
      this.heading = best;
      if (best === NORTH || best === SOUTH) path.push(strip.between(at, best));
      at = steps[at * STEP_KINDS + best] ?? NO_LOCAL;
      path.push(at);
    }
    return at;
  }

  /** Make a node somebody walks over dearer for the lanes still to come. */
  share(node: number, cost: SharedCost): void {
    const known = this.shared[node] ?? 0;
    this.shared[node] = known === 0 ? cost.first : Math.min(cost.most, known + cost.more);
  }

  /** {@link share} a node of a band's lane, and make the ones beside it a little dearer too. */
  occupy(node: number): void {
    const { beside } = this;
    const { steps } = this.strip;
    this.share(node, LANE_SHARED);
    for (let edge = 0; edge < HEX_EDGE_COUNT; edge++) {
      const next = steps[node * STEP_KINDS + edge] ?? NO_LOCAL;
      if (next === NO_LOCAL) continue;
      const along = edge === HEX_EDGE.EAST || edge === HEX_EDGE.WEST;
      beside[next] = Math.max(beside[next] ?? 0, along ? BESIDE_ALONG_ROW : BESIDE_ACROSS_ROWS);
    }
  }
}

/** A quickest walk under way that keeps to one side, and the clock place of its last step. */
interface Hugging {
  readonly path: number[];
  heading: number;
}

function endOf(walk: Hugging): number {
  return walk.path.at(-1) ?? NO_LOCAL;
}

/** The place in the clockwise round of the middle one of a node's quickest steps, which lie side by side. */
function middleClock(ways: number): number {
  let first = NONE;
  let count = 0;
  for (let clock = 0; clock < STEP_KINDS; clock++) {
    const open = (ways & (1 << (CLOCKWISE[clock] ?? 0))) !== 0;
    const before = (ways & (1 << (CLOCKWISE[(clock + STEP_KINDS - 1) % STEP_KINDS] ?? 0))) !== 0;
    if (open) count += 1;
    if (open && !before && first === NONE) first = clock;
  }
  return ((first === NONE ? 0 : first) + ((count - 1) >> 1)) % STEP_KINDS;
}
