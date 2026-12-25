import type { BlockOverlay } from '../../nav/block-overlay.js';
import { BEARINGS_PER_TURN, bearingBetween, bearingTurn, doubledColumn } from '../../nav/compass.js';
import {
  type HalfCellNode,
  HEX_DIRECTIONS,
  type HexDirection,
  hexDistance,
  stepHex,
} from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';

// The course a ship lays over a found route (owner's choice; the original sails the route as found, along
// the lattice's own directions and round its corners on the spot). Over open water the way to a goal is a
// straight line of single steps, no longer than the route it replaces, and a ship sent well off the way
// its hull lies comes about on an arc where the water has room for one.

/** The water a hull may lay its course over: open to it, and joined step by step. */
export interface OpenWater {
  readonly terrain: TerrainGraph;
  readonly blocked: BlockOverlay;
}

/** The single steps of the straight line from `from` to `to`, `from` left out: the two lattice directions
 *  the line lies between, spread evenly. */
export function straightSteps(from: HalfCellNode, to: HalfCellNode): HalfCellNode[] {
  const across = doubledColumn(to) - doubledColumn(from);
  const rows = to.hy - from.hy;
  const reach = Math.abs(rows);
  const down = rows > 0;
  const eastward: HexDirection = down ? 'southEast' : 'northEast';
  const westward: HexDirection = down ? 'southWest' : 'northWest';
  const flat = Math.abs(across) >= reach;
  const first: HexDirection = flat ? (across > 0 ? 'east' : 'west') : eastward;
  const second: HexDirection = flat && across > 0 ? eastward : westward;
  const firsts = flat ? (Math.abs(across) - reach) / 2 : (reach + across) / 2;
  const count = flat ? firsts + reach : reach;
  /** How many of the first `i` steps go `first`, rounded to the nearest. */
  const share = (i: number): number => Math.floor((2 * i * firsts + count) / (2 * count));
  const steps: HalfCellNode[] = [];
  let at = from;
  for (let i = 0; i < count; i++) {
    at = stepHex(at, share(i + 1) > share(i) ? first : second);
    steps.push(at);
  }
  return steps;
}

/** The straight line from `from` to `to` where every step of it is open water, else null. */
export function openLine(water: OpenWater, from: HalfCellNode, to: HalfCellNode): HalfCellNode[] | null {
  const steps = straightSteps(from, to);
  return allOpen(water, from, steps) ? steps : null;
}

function allOpen(water: OpenWater, from: HalfCellNode, steps: readonly HalfCellNode[]): boolean {
  const { terrain, blocked } = water;
  let left = terrain.nodeAtClamped(from.hx, from.hy);
  for (const { hx, hy } of steps) {
    if (!terrain.inBounds(hx, hy)) return false;
    const node = terrain.nodeAt(hx, hy);
    if (!terrain.traversable(node, 'water') || blocked.has(node) || !terrain.joined(left, node)) return false;
    left = node;
  }
  return true;
}

/**
 * `path` with its corners cut wherever the water between two of its nodes is open: from each corner a
 * straight line runs to the farthest node a halving search over the rest finds in the open. Every stretch
 * keeps its number of steps or loses some.
 */
export function straightenCourse(water: OpenWater, path: readonly NodeId[]): NodeId[] {
  const { terrain } = water;
  const nodes = path.map((node) => ({ hx: terrain.xOf(node), hy: terrain.yOf(node) }));
  const out: NodeId[] = path.slice(0, 1);
  const last = nodes.length - 1;
  let at = 0;
  while (at < last) {
    const from = nodes[at] as HalfCellNode;
    let reach = last - at;
    let line: HalfCellNode[] | null = null;
    while (reach > 1) {
      line = openLine(water, from, nodes[at + reach] as HalfCellNode);
      if (line !== null) break;
      reach = Math.floor(reach / 2);
    }
    if (line === null) out.push(path[at + 1] as NodeId);
    else for (const { hx, hy } of line) out.push(terrain.nodeAt(hx, hy));
    at += line === null ? 1 : reach;
  }
  return out;
}

// Coming about. The values are an approximation tuned by eye.

/** The turn from which a ship sails an arc instead of swinging as it goes: past a sixth of a turn. */
const ARC_MIN_TURN = Math.floor(BEARINGS_PER_TURN / 5);
/** The steps an arc goes between two of the lattice's directions: a wide arc, and a tight one for less
 *  room. */
const ARC_STEPS_PER_SIDE = [3, 2] as const;
/** The most an arc's last direction may lie off the line it leaves on: half the widest turn between two
 *  neighbouring lattice directions. */
const ARC_EXIT_TURN = Math.floor(BEARINGS_PER_TURN / 10);
/** A goal nearer than this is worked round to on the spot. */
const ARC_MIN_DISTANCE = 7;
/** The most steps coming about may add to a route. */
const ARC_MAX_DETOUR = 14;
/** How far along its route an arc looks for a node to leave for. */
const ARC_REJOIN_STEPS = 48;

/**
 * The steps of `route` from `start` for a hull lying on `bearing`: `route` itself where it leads about the
 * way the hull lies, else one step ahead and round the shorter side, or the other where that is closed,
 * until a straight line leads on to the route. A ship with no room for either takes `route` and swings
 * round on the spot.
 */
export function comeAbout(
  water: OpenWater,
  start: HalfCellNode,
  bearing: number,
  route: readonly HalfCellNode[],
  aimSteps: number,
): readonly HalfCellNode[] {
  const aim = route[Math.min(aimSteps, route.length) - 1];
  const goal = route.at(-1);
  if (aim === undefined || goal === undefined || hexDistance(start, goal) < ARC_MIN_DISTANCE) return route;
  const course = bearingBetween(start, aim);
  if (course === undefined) return route;
  const turn = bearingTurn(bearing, course);
  if (Math.abs(turn) < ARC_MIN_TURN) return route;
  const side = turn > 0 ? 1 : -1;
  for (const steps of ARC_STEPS_PER_SIDE) {
    const arc =
      arcOnto(water, start, bearing, route, side, steps) ??
      arcOnto(water, start, bearing, route, side === 1 ? -1 : 1, steps);
    if (arc !== null) return arc;
  }
  return route;
}

function arcOnto(
  water: OpenWater,
  start: HalfCellNode,
  bearing: number,
  route: readonly HalfCellNode[],
  side: 1 | -1,
  stepsPerSide: number,
): readonly HalfCellNode[] | null {
  const sides = HEX_DIRECTIONS.length;
  let heading = nearestDirection(start, bearing);
  const arc: HalfCellNode[] = [];
  let at = start;
  let steps = 1; // straight ahead first, as the hull lies
  for (let turned = 0; turned < sides; turned++) {
    const leg: HalfCellNode[] = [];
    let end = at;
    for (let i = 0; i < steps; i++) {
      end = stepHex(end, HEX_DIRECTIONS[heading] as HexDirection);
      leg.push(end);
    }
    if (!allOpen(water, at, leg)) return null;
    arc.push(...leg);
    const lies = bearingBetween(at, end) ?? bearing;
    at = end;
    if (turned > 0) {
      const rest = leaveArc(water, at, lies, route);
      if (rest !== null) {
        return arc.length + rest.length <= route.length + ARC_MAX_DETOUR ? [...arc, ...rest] : null;
      }
    }
    heading = (heading + side + sides) % sides;
    steps = stepsPerSide;
  }
  return null;
}

/** The way on from an arc's end `at`, sailed on `bearing`: a straight line to the farthest node of `route`
 *  that lies about ahead in the open, and the route from there. */
function leaveArc(
  water: OpenWater,
  at: HalfCellNode,
  bearing: number,
  route: readonly HalfCellNode[],
): HalfCellNode[] | null {
  const ahead = (i: number): HalfCellNode[] | null => {
    const node = route[i];
    const course = node === undefined ? undefined : bearingBetween(at, node);
    if (node === undefined || course === undefined) return null;
    if (Math.abs(bearingTurn(bearing, course)) > ARC_EXIT_TURN) return null;
    return openLine(water, at, node);
  };
  const last = route.length - 1;
  for (let i = last; i >= 0; i = i === last ? Math.min(last, ARC_REJOIN_STEPS) - 1 : i - 1) {
    const line = ahead(i);
    if (line !== null) return [...line, ...route.slice(i + 1)];
  }
  return null;
}

/** The index of the lattice direction a hull on `bearing` lies nearest. */
function nearestDirection(from: HalfCellNode, bearing: number): number {
  let nearest = 0;
  let least = BEARINGS_PER_TURN;
  for (const [i, direction] of HEX_DIRECTIONS.entries()) {
    const off = Math.abs(bearingTurn(bearing, bearingBetween(from, stepHex(from, direction)) ?? 0));
    if (off < least) {
      least = off;
      nearest = i;
    }
  }
  return nearest;
}
