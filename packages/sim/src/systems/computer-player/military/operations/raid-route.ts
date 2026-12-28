import type { HalfCellNode } from '../../../../nav/halfcell.js';
import { hexDistance, nodeManhattan } from '../../../../nav/halfcell.js';
import { NO_COMPONENT, type NodeId, type TerrainGraph } from '../../../../nav/terrain/index.js';
import { type AlarmHouse, inFire } from './raid-houses.js';

// The way a raid walks: a cheapest route over coarse squares of its land, off the straight road on one side,
// round the enemy's bows and the fighters it sees. Every figure is authored.

/** The side of one square of the search, in half-cell nodes: a quarter of a tower's reach, fine enough to
 *  find the gaps between towers, coarse enough to search a whole map per raid. */
const ROUTE_CELL_NODES = 8;
/** Every how many squares of the route the band gets a waypoint: near enough together that the pathfinder's
 *  own way between two never strays far off the searched one, round a rock and back under a bow. */
const WAYPOINT_EVERY_SQUARES = 2;
/** Step costs: a straight and a diagonal step between squares, near 1 : sqrt 2. */
const STRAIGHT_STEP = 2;
const DIAGONAL_STEP = 3;
/** How many times a step costs in an enemy's reach: the band leaves it the shortest way and goes a long way
 *  round rather than through it. */
const COVERED_COST = 10;
/** The same within half that reach: a band the enemy is upon runs from him, not past him. */
const CLOSE_COST = 40;
/** The most squares of a way that start it off in an enemy's reach: the way out of one, not through it. */
const WAY_OUT_SQUARES = 4;
/** How many times a step costs between two squares joined by a walk round something in the way, and how far
 *  past the two squares that walk may lead, in half-cell nodes. */
const ROUND_COST = 2;
const ROUND_MARGIN_NODES = 4;
/** How near the enemy's start every step is dearer, in half-cell nodes, and how many times: the core of a
 *  base, so a band without towers in its way still comes in from the side. */
export const BASE_BERTH_NODES = 40;
export const BASE_BERTH_COST = 3;
/** How many times a step costs on the straight road to the target or on the side the raid leaves alone, and
 *  how far off the road its own side begins, in half-cell nodes. */
const ROAD_COST = 3;
const ROAD_HALF_WIDTH_NODES = 24;

/** Ground an enemy strikes, `reach` map points round a spot, or of it what lies in the reach of a `house`. */
export interface Cover {
  readonly at: HalfCellNode;
  readonly reach: number;
  readonly house?: AlarmHouse;
}

export function covered(covers: readonly Cover[], at: HalfCellNode): boolean {
  return covers.some((cover) => coveredBy(cover, at));
}

function coveredBy({ at: centre, reach, house }: Cover, at: HalfCellNode): boolean {
  return hexDistance(centre, at) <= reach && (house === undefined || inFire(house, at));
}

/** Which side of the straight road a raid keeps to, looking down it. */
export type FlankSide = 'left' | 'right';

export interface RaidWay {
  /** Where the band turns on its way, its goal left out; fresh objects, since a raid keeps them. */
  readonly waypoints: HalfCellNode[];
  /** The way leads through an enemy's reach, but for the way out of one it may start in. */
  readonly underFire: boolean;
}

/**
 * The way from `from` to `to` over the land `from` stands on: the cheapest over squares of
 * {@link ROUTE_CELL_NODES}, dear in the reach of `covers`, round `base` and off the `side` it keeps to. Null
 * when the squares do not join them or `from` is no land. Costs the land's squares, and per cover the squares
 * round its reach.
 */
export function raidRoute(
  terrain: TerrainGraph,
  from: HalfCellNode,
  to: HalfCellNode,
  covers: readonly Cover[],
  base: HalfCellNode | null = null,
  side: FlankSide | null = null,
): RaidWay | null {
  const component = terrain.componentOf(terrain.nodeAtClamped(from.hx, from.hy));
  if (component === NO_COMPONENT) return null;
  const land = landSquares(terrain, component);
  const start = squareOf(land, from);
  const goal = squareOf(land, to);
  const under = coveredSquares(land, covers);
  const weightAt = (square: number): number => {
    const at = land.nodes[square];
    if (at === undefined) return 1;
    let weight = 1;
    const cover = under[square] ?? CLEAR;
    if (cover !== CLEAR && square !== goal) weight *= cover === CLOSE ? CLOSE_COST : COVERED_COST;
    if (base !== null && nodeManhattan(at, base) <= BASE_BERTH_NODES) weight *= BASE_BERTH_COST;
    if (side !== null && !onSide(from, to, side, at)) weight *= ROAD_COST;
    return weight;
  };
  // At the ends it walks from where the band stands and to its target, not between the squares' nodes.
  const path = cheapestSquares(land, start, goal, weightAt, (square, next, way) =>
    square === start || next === goal
      ? walkOf(terrain, square === start ? from : land.nodes[square], next === goal ? to : land.nodes[next])
      : walkBetween(terrain, land, square, next, way),
  );
  if (path === null) return null;
  let left = false;
  let underFire = false;
  let within = 0;
  const waypoints: HalfCellNode[] = [];
  for (let i = 1; i < path.length - 1; i++) {
    const square = path[i] as number;
    if (under[square] === CLEAR) left = true;
    else if (left || ++within > WAY_OUT_SQUARES) underFire = true;
    if (i % WAYPOINT_EVERY_SQUARES !== 0 || path.length - 1 - i < WAYPOINT_EVERY_SQUARES / 2) continue;
    const at = land.nodes[square];
    if (at !== undefined) waypoints.push({ hx: at.hx, hy: at.hy });
  }
  return { waypoints, underFire };
}

/** Whether `at` lies on `side` of the straight road from `from` to `to`, clear of the road itself. */
export function onSide(from: HalfCellNode, to: HalfCellNode, side: FlankSide, at: HalfCellNode): boolean {
  const dx = to.hx - from.hx;
  const dy = to.hy - from.hy;
  const off = dx * (at.hy - from.hy) - dy * (at.hx - from.hx);
  const clear = ROAD_HALF_WIDTH_NODES * Math.max(Math.abs(dx), Math.abs(dy));
  return side === 'right' ? off > clear : off < -clear;
}

/** One land's route squares: each square's first walkable probe node on the land, row-major, undefined where
 *  it has none, and what is known of the straight walks between neighbours. Walkability never changes, so
 *  one per terrain and land. */
export interface LandSquares {
  readonly box: { readonly minX: number; readonly minY: number };
  readonly columns: number;
  readonly rows: number;
  readonly nodes: readonly (HalfCellNode | undefined)[];
  /** Per square and {@link NEIGHBOURS} entry, the walk between the two nodes. */
  readonly walks: Uint8Array;
}

/** How two neighbouring squares join: not yet looked at, by a straight walk, by one round something in the
 *  way, or not at all. */
const UNREAD = 0;
export const STRAIGHT = 1;
const ROUND = 2;
const APART = 3;

const landSquaresByTerrain = new WeakMap<TerrainGraph, Map<number, LandSquares>>();

export function landSquares(terrain: TerrainGraph, land: number): LandSquares {
  let byLand = landSquaresByTerrain.get(terrain);
  if (byLand === undefined) {
    byLand = new Map();
    landSquaresByTerrain.set(terrain, byLand);
  }
  const held = byLand.get(land);
  if (held !== undefined) return held;
  const box = terrain.componentBounds(land);
  const side = ROUTE_CELL_NODES;
  const columns = Math.floor((box.maxX - box.minX) / side) + 1;
  const rows = Math.floor((box.maxY - box.minY) / side) + 1;
  const nodes: (HalfCellNode | undefined)[] = new Array(columns * rows);
  const half = side >> 1;
  const quarter = side >> 2;
  const probes = [
    [half, half],
    [quarter, quarter],
    [side - quarter, quarter],
    [quarter, side - quarter],
    [side - quarter, side - quarter],
  ] as const;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      for (const [dx, dy] of probes) {
        const node = terrain.nodeAtClamped(box.minX + column * side + dx, box.minY + row * side + dy);
        if (!terrain.isWalkable(node) || terrain.componentOf(node) !== land) continue;
        nodes[row * columns + column] = nodeOfId(terrain, node);
        break;
      }
    }
  }
  const walks = new Uint8Array(columns * rows * NEIGHBOURS.length);
  const squares = { box, columns, rows, nodes, walks };
  byLand.set(land, squares);
  return squares;
}

export function squareOf({ box, columns, rows }: LandSquares, at: HalfCellNode): number {
  const clamp = (value: number, last: number) => Math.min(Math.max(value, 0), last);
  return (
    clamp(Math.floor((at.hy - box.minY) / ROUTE_CELL_NODES), rows - 1) * columns +
    clamp(Math.floor((at.hx - box.minX) / ROUTE_CELL_NODES), columns - 1)
  );
}

export const CLEAR = 0;
const COVERED = 1;
const CLOSE = 2;

/** How the squares of `land` lie to `covers`: {@link CLEAR} of all, in the reach of one, or within half of it. */
export function coveredSquares(land: LandSquares, covers: readonly Cover[]): Uint8Array {
  const { box, columns, rows, nodes } = land;
  const under = new Uint8Array(columns * rows);
  for (const cover of covers) {
    // A hex circle spans as many rows up and down as nodes across.
    const span = Math.ceil(cover.reach / ROUTE_CELL_NODES) + 1;
    const column = Math.floor((cover.at.hx - box.minX) / ROUTE_CELL_NODES);
    const row = Math.floor((cover.at.hy - box.minY) / ROUTE_CELL_NODES);
    for (let y = Math.max(row - span, 0); y <= Math.min(row + span, rows - 1); y++) {
      for (let x = Math.max(column - span, 0); x <= Math.min(column + span, columns - 1); x++) {
        const square = y * columns + x;
        const at = nodes[square];
        if (at === undefined || !coveredBy(cover, at)) continue;
        if (hexDistance(at, cover.at) <= cover.reach / 2) under[square] = CLOSE;
        else if (under[square] === CLEAR) under[square] = COVERED;
      }
    }
  }
  return under;
}

const NEIGHBOURS = [
  [1, 0, STRAIGHT_STEP],
  [-1, 0, STRAIGHT_STEP],
  [0, 1, STRAIGHT_STEP],
  [0, -1, STRAIGHT_STEP],
  [1, 1, DIAGONAL_STEP],
  [-1, 1, DIAGONAL_STEP],
  [1, -1, DIAGONAL_STEP],
  [-1, -1, DIAGONAL_STEP],
] as const;

/** How a man walks from the node of `square` to that of its neighbour `next`, `way` of {@link NEIGHBOURS};
 *  looked at once per terrain. */
function walkBetween(
  terrain: TerrainGraph,
  land: LandSquares,
  square: number,
  next: number,
  way: number,
): number {
  const slot = square * NEIGHBOURS.length + way;
  const known = land.walks[slot] ?? UNREAD;
  if (known !== UNREAD) return known;
  const walk = walkOf(terrain, land.nodes[square], land.nodes[next]);
  land.walks[slot] = walk;
  return walk;
}

function walkOf(terrain: TerrainGraph, a: HalfCellNode | undefined, b: HalfCellNode | undefined): number {
  if (a === undefined || b === undefined) return APART;
  if (walksStraight(terrain, a, b)) return STRAIGHT;
  return walksRound(terrain, a, b) ? ROUND : APART;
}

function walksStraight(terrain: TerrainGraph, a: HalfCellNode, b: HalfCellNode): boolean {
  const dx = b.hx - a.hx;
  const dy = b.hy - a.hy;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let k = 1; k < steps; k++) {
    const x = a.hx + Math.floor((2 * dx * k + steps) / (2 * steps));
    const y = a.hy + Math.floor((2 * dy * k + steps) / (2 * steps));
    if (!terrain.isWalkable(terrain.nodeAtClamped(x, y))) return false;
  }
  return true;
}

/** Whether a walk joins `a` and `b` inside the box round them, {@link ROUND_MARGIN_NODES} wider. */
function walksRound(terrain: TerrainGraph, a: HalfCellNode, b: HalfCellNode): boolean {
  const minX = Math.min(a.hx, b.hx) - ROUND_MARGIN_NODES;
  const maxX = Math.max(a.hx, b.hx) + ROUND_MARGIN_NODES;
  const minY = Math.min(a.hy, b.hy) - ROUND_MARGIN_NODES;
  const maxY = Math.max(a.hy, b.hy) + ROUND_MARGIN_NODES;
  const goal = terrain.nodeAtClamped(b.hx, b.hy);
  const first = terrain.nodeAtClamped(a.hx, a.hy);
  const seen = new Set<NodeId>([first]);
  const queue = [first];
  const neighbours: NodeId[] = [];
  for (let head = 0; head < queue.length; head++) {
    const count = terrain.walkableNeighboursInto(queue[head] as NodeId, neighbours);
    for (let k = 0; k < count; k++) {
      const node = neighbours[k] as NodeId;
      if (node === goal) return true;
      const x = terrain.xOf(node);
      const y = terrain.yOf(node);
      if (x < minX || x > maxX || y < minY || y > maxY || seen.has(node)) continue;
      seen.add(node);
      queue.push(node);
    }
  }
  return false;
}

/** The cheapest chain of squares from `start` to `goal`, both included, stepping onto a square at its step
 *  cost times `weight(square)`, more where `walk` finds none but one round something ({@link walkBetween});
 *  null when none joins them. Buckets by cost, each in push order, so the result never depends on more than
 *  the grid. */
export function cheapestSquares(
  { columns, rows, nodes }: Pick<LandSquares, 'columns' | 'rows' | 'nodes'>,
  start: number,
  goal: number,
  weight: (square: number) => number,
  walk: (square: number, next: number, way: number) => number,
): number[] | null {
  const cost = new Int32Array(columns * rows).fill(-1);
  const cameFrom = new Int32Array(columns * rows).fill(-1);
  const buckets: number[][] = [[start]];
  cost[start] = 0;
  for (let at = 0; at < buckets.length; at++) {
    for (const square of buckets[at] ?? []) {
      if (cost[square] !== at) continue;
      if (square === goal) {
        const path = [goal];
        for (let back = cameFrom[goal] ?? -1; back !== -1; back = cameFrom[back] ?? -1) path.push(back);
        return path.reverse();
      }
      const x = square % columns;
      const y = Math.floor(square / columns);
      for (let way = 0; way < NEIGHBOURS.length; way++) {
        const [dx, dy, step] = NEIGHBOURS[way] as (typeof NEIGHBOURS)[number];
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue;
        const next = ny * columns + nx;
        if (nodes[next] === undefined && next !== goal) continue;
        const known = cost[next] ?? -1;
        if (known !== -1 && known <= at + step) continue;
        const joined = walk(square, next, way);
        if (joined === APART) continue;
        const total = at + step * weight(next) * (joined === ROUND ? ROUND_COST : 1);
        if (known !== -1 && known <= total) continue;
        cost[next] = total;
        cameFrom[next] = square;
        const bucket = buckets[total];
        if (bucket === undefined) buckets[total] = [next];
        else bucket.push(next);
      }
    }
  }
  return null;
}

function nodeOfId(terrain: TerrainGraph, node: NodeId): HalfCellNode {
  const { x, y } = terrain.coordsOf(node);
  return { hx: x, hy: y };
}
