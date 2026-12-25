import { type Fixed, fx } from '../../../core/fixed.js';
import type { BlockOverlay } from '../../../nav/block-overlay.js';
import { HALF_ROW_PX } from '../../../nav/node-circle.js';
import { findPathWithin, type SearchStats, straightenColumnSteps } from '../../../nav/pathfinding/index.js';
import { type NodeId, nodeLatticeDistance, type TerrainGraph } from '../../../nav/terrain/index.js';
import { GroupLanes } from '../group-lanes.js';
import { type Marcher, marchFiles, turnsBack } from './files.js';
import { MarchLanes, type SharedCost } from './lanes.js';
import { FILE_PX, MarchStrip, NO_LOCAL, pixelLength } from './strip.js';

/** The shortest guide, in nodes, worth laying lanes along. Authored: below it a band only shifts. */
export const MARCH_MIN_NODES = 16;
/** The most steps a strip reaches round either end of the guide. Authored: a cost guard above the square a
 *  thousand men stand in. */
const END_REACH_MAX = 96;
/** Pixels of ground past the outermost lane, which let a lane round a small obstacle on its outer side.
 *  Authored: three rows. */
const SPARE_PX = 3 * HALF_ROW_PX;
/** The settle cap of a man's search off his lane to his own place. */
const PLACE_MAX_EXPLORED = 1024;
/** About a step in pixels, by which the turn off a lane to a place beside it comes the earlier. */
const STEP_PX = 25;
/** Heavier than any ground: a straight way of a few steps to a man's own place takes what it crosses. */
const ANY_GROUND: Fixed = fx.fromInt(255);

/** Files' breadth beside his own way a man walking after his band looks for a free lane in. Authored. */
const LATE_FILES = 2;
/** Mates who pass a node within this many steps of a man make him look for a lane beside it. Authored:
 *  about the depth of a band of fifty. */
const TOGETHER_STEPS = 8;
/** What such mates make a node cost him, against 16 for a step over grass. Authored: he goes a little out of
 *  his way to walk beside them, and shares it with them rather than go far. */
const MATE_SHARED: SharedCost = { first: 3, more: 1, most: 8 };
/** Lattice steps round a lone man's two ends, whatever stands on them. */
const LONE_REACH = 4;

/** The place dealt to a man and his way there, null when he has to find one himself. */
export interface PlannedMarch {
  readonly goal: NodeId;
  readonly path: NodeId[] | null;
}

/** A mate's walk under way: the stops of his route from `next` on are still ahead of him. */
export interface MateWalk {
  readonly stops: readonly NodeId[];
  readonly next: number;
}

/** Lays out the marches of one terrain, a way side by side for each man of a band. */
export class MarchPlanner {
  private readonly strip: MarchStrip;
  private readonly lanes: MarchLanes;
  private readonly straight: GroupLanes;

  constructor(private readonly terrain: TerrainGraph) {
    this.strip = new MarchStrip(terrain);
    this.lanes = new MarchLanes(this.strip);
    this.straight = new GroupLanes(terrain);
  }

  /**
   * Ways for the men of `band` under `blocked`, side by side along `guide`, the way of its middle man
   * ({@link middleMan}). Friends standing on the nodes of `occupied` are walked round where there is room. With
   * `interchangeable` places a man may be given another's. One missing from the answer does not go this way
   * ({@link joins}) and keeps his place; so does everybody when the way is too short for lanes or goes for one
   * man alone.
   */
  plan<K extends number>(
    guide: readonly NodeId[],
    blocked: BlockOverlay,
    occupied: BlockOverlay | undefined,
    band: readonly Marcher<K>[],
    interchangeable: boolean,
    stats: SearchStats,
  ): Map<K, PlannedMarch> {
    const planned = new Map<K, PlannedMarch>();
    const start = guide[0];
    const goal = guide.at(-1);
    if (start === undefined || goal === undefined || guide.length < MARCH_MIN_NODES) return planned;
    const { terrain, strip, lanes } = this;
    this.straight.reset();
    let files = marchFiles(terrain, guide, band, interchangeable);
    // Half the band's breadth would do on a guide down its middle; half as much again makes up for one that
    // runs along an edge of the open ground. Authored.
    const halfBreadth = ((files.length - 1) * FILE_PX) / 2;
    strip.lay(guide, blocked, {
      beside: halfBreadth + (halfBreadth >> 1) + SPARE_PX,
      start: reachRound(
        terrain,
        start,
        band.map((m) => m.start),
      ),
      end: reachRound(
        terrain,
        goal,
        band.map((m) => m.goal),
      ),
    });
    const joined = band.filter(this.joins(guide));
    if (joined.length < 2) return planned;
    if (joined.length < band.length) files = marchFiles(terrain, guide, joined, interchangeable);
    lanes.begin(occupied);
    for (const file of files)
      for (const man of file.men) planned.set(man.key, { goal: man.goal, path: null });
    for (const index of centreOut(files.length)) {
      const file = files[index];
      if (file === undefined) continue;
      const from = file.men.map((man) => strip.local(man.start));
      lanes.search(strip.local(file.farthest), from);
      let longest: number[] = [];
      let farthest = -1;
      file.men.forEach((man, i) => {
        const local = from[i] ?? NO_LOCAL;
        if (!lanes.reached(local)) return;
        const walk = lanes.walk(local);
        const cost = lanes.costOf(local);
        if (cost > farthest) {
          farthest = cost;
          longest = walk;
        }
        planned.set(man.key, { goal: man.goal, path: this.toPlace(blocked, walk, man.goal, stats) });
      });
      for (const node of longest) lanes.occupy(node);
    }
    return planned;
  }

  /**
   * `guide`, the quickest way of a man who sets out alone, moved beside the `mates` who walk the same way at
   * about the same time, so men who leave one after another do not file down one line. Null when no mate is
   * near him, and the guide is his way.
   */
  besideMates(
    blocked: BlockOverlay,
    occupied: BlockOverlay | undefined,
    guide: readonly NodeId[],
    mates: readonly MateWalk[],
  ): NodeId[] | null {
    const goal = guide.at(-1);
    if (goal === undefined || guide.length < MARCH_MIN_NODES || mates.length === 0) return null;
    const { terrain, strip, lanes } = this;
    strip.lay(guide, blocked, {
      beside: LATE_FILES * FILE_PX + SPARE_PX,
      start: LONE_REACH,
      end: LONE_REACH,
    });
    lanes.begin(occupied);
    const stepsTo = stepsAlong(terrain, guide);
    let near = false;
    for (const { stops, next } of mates) {
      for (let i = next; i < stops.length; i++) {
        const local = strip.local(stops[i] as NodeId);
        if (local === NO_LOCAL) continue;
        if (Math.abs(i - next - (stepsTo[strip.station[local] ?? 0] ?? 0)) > TOGETHER_STEPS) continue;
        lanes.share(local, MATE_SHARED);
        near = true;
      }
    }
    if (!near) return null;
    lanes.search(guide.length - 1, [0]);
    return lanes.reached(0) ? lanes.walk(0).map((local) => strip.nodeAt(local)) : null;
  }

  /**
   * Whether a man goes along `guide`, whose strip is laid: he and his place are not cut off from it. Where it
   * turns back round a wall or a river, he also has to stand at its start and his place at its end, or the
   * men of both banks would trade places over it.
   */
  private joins(guide: readonly NodeId[]): (man: Marcher) => boolean {
    const { strip, terrain } = this;
    const back = turnsBack(terrain, guide);
    const half = guide.length >> 1;
    return ({ start, goal }) => {
      const from = strip.local(start);
      const to = strip.local(goal);
      if (from === NO_LOCAL || to === NO_LOCAL) return false;
      return !back || ((strip.station[from] ?? 0) < half && (strip.station[to] ?? 0) >= half);
    };
  }

  /** `walk` cut off where it best turns to `place`, which lies on or beside its last stretch. */
  private toPlace(
    blocked: BlockOverlay,
    walk: readonly number[],
    place: NodeId,
    stats: SearchStats,
  ): NodeId[] | null {
    const { strip, terrain } = this;
    const local = strip.local(place);
    if (local === NO_LOCAL) return null;
    let nearest = walk.length - 1;
    let distance = Number.POSITIVE_INFINITY;
    for (let i = walk.length - 1; i >= 0; i--) {
      const node = walk[i] ?? 0;
      const d = pixelLength(strip.xAt(node) - strip.xAt(local), strip.yAt(node) - strip.yAt(local));
      if (d < distance) {
        distance = d;
        nearest = i;
      }
    }
    const nodes = (end: number): NodeId[] => walk.slice(0, end + 1).map((l) => strip.nodeAt(l));
    if (distance === 0) return nodes(nearest);
    const early = Math.max(0, nearest - 2 * Math.trunc(distance / STEP_PX) - 2);
    for (const at of [early, (early + nearest) >> 1, nearest]) {
      const tail = this.straight.direct(blocked, strip.nodeAt(walk[at] ?? 0), place, ANY_GROUND);
      if (tail !== null) return withTail(nodes(at), tail);
    }
    const from = strip.nodeAt(walk[nearest] ?? 0);
    const tail = findPathWithin(terrain, from, place, blocked, stats, PLACE_MAX_EXPLORED);
    return typeof tail === 'string' ? null : withTail(nodes(nearest), tail);
  }
}

/** `walk` and on along `tail`, which sets out from its last node, without going on to a node the tail comes back
 *  to. */
function withTail(walk: NodeId[], tail: readonly NodeId[]): NodeId[] {
  for (let i = tail.length - 1; i > 0; i--) {
    const met = walk.lastIndexOf(tail[i] as NodeId);
    if (met >= 0) return walk.slice(0, met).concat(tail.slice(i));
  }
  return walk.concat(tail.slice(1));
}

/** The man of `band` most in the middle both of where it stands and of where it goes. Its guide is a way one of
 *  them has to walk, so it never leads from the men on one bank of a river to the places on the other. */
export function middleMan<K extends number>(
  terrain: TerrainGraph,
  band: readonly Marcher<K>[],
): Marcher<K> | undefined {
  const from = middleOf(
    terrain,
    band.map((m) => m.start),
  );
  const to = middleOf(
    terrain,
    band.map((m) => m.goal),
  );
  let best: Marcher<K> | undefined;
  let distance = Number.POSITIVE_INFINITY;
  for (const man of band) {
    const off = nodeLatticeDistance(terrain, man.start, from) + nodeLatticeDistance(terrain, man.goal, to);
    if (off >= distance) continue;
    best = man;
    distance = off;
  }
  return best;
}

/** The steps a walker has taken as he comes to each node of `path`, a column of two rows being one. */
function stepsAlong(terrain: TerrainGraph, path: readonly NodeId[]): Int32Array {
  const steps = new Int32Array(path.length);
  let at = 0;
  straightenColumnSteps(terrain, path).forEach((stop, step) => {
    for (; at < path.length; at++) {
      steps[at] = step;
      if (path[at] === stop) {
        at += 1;
        break;
      }
    }
  });
  return steps;
}

/** Steps from `centre` that take every node of `nodes` in. */
function reachRound(terrain: TerrainGraph, centre: NodeId, nodes: readonly NodeId[]): number {
  let reach = 0;
  for (const node of nodes) {
    const across = Math.abs(terrain.xOf(node) - terrain.xOf(centre));
    const down = Math.abs(terrain.yOf(node) - terrain.yOf(centre));
    reach = Math.max(reach, across + down + 2);
  }
  return Math.min(reach, END_REACH_MAX);
}

/** The node in the middle of `nodes`, whatever ground it is. */
function middleOf(terrain: TerrainGraph, nodes: readonly NodeId[]): NodeId {
  let x = 0;
  let y = 0;
  for (const node of nodes) {
    x += terrain.xOf(node);
    y += terrain.yOf(node);
  }
  return terrain.nodeAt(Math.trunc(x / nodes.length), Math.trunc(y / nodes.length));
}

/** `0..count-1` from the middle outwards. */
function centreOut(count: number): number[] {
  const middle = (count - 1) >> 1;
  const order: number[] = [];
  for (let i = 0; order.length < count; i++) {
    if (middle + i < count) order.push(middle + i);
    if (i > 0 && middle - i >= 0) order.push(middle - i);
  }
  return order;
}
