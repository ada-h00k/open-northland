import { type BuildingFootprint, hexDistanceBetween } from '@open-northland/data';
import { MoveGoal, Position } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, nodeOfPosition } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { translatedCells } from '../../footprint/geometry.js';
import { redirectRoute } from '../../movement/nav-state.js';
import { nearestStand } from '../../rendezvous.js';
import { stationaryOwnedSettlers } from '../../settlers/planner/spacing.js';

// A stall is the part of a house's own body thin enough to talk across: open ground above it on the map, where
// its merchant stands, and open ground below it, where the customer does.

/** The most half-cell rows from a merchant behind his stall to the customer in front of it. Authored value, two
 *  cells: a hall's body runs deeper than that. */
const COUNTER_ROWS = 4;

/** Which side of a stall a node looks across it to, in rows: the customer's lies down the screen. */
type Side = 1 | -1;

/** The nodes `footprint` blocks for a house standing on `anchor`. */
export function houseBody(
  terrain: TerrainGraph,
  footprint: BuildingFootprint | undefined,
  anchor: HalfCellNode,
): ReadonlySet<NodeId> {
  return new Set(translatedCells(terrain, footprint?.blocked ?? [], anchor.hx, anchor.hy));
}

/** The ground straight across the stall of `body` right beside `from`, on its `side`: a node, or the two of a
 *  row the line passes between. Empty where nothing of the house stands there or it runs deeper than a stall. */
function acrossStall(
  terrain: TerrainGraph,
  body: ReadonlySet<NodeId>,
  from: HalfCellNode,
  side: Side,
): HalfCellNode[] {
  // Odd rows stand half a step to the right.
  const left = from.hx - 1 + (from.hy & 1);
  for (let rows = 1; rows <= COUNTER_ROWS; rows++) {
    const hy = from.hy + side * rows;
    const row = (rows & 1) === 0 ? [from.hx] : [left, left + 1];
    const open = row
      .filter((hx) => terrain.inBounds(hx, hy) && !body.has(terrain.nodeAt(hx, hy)))
      .map((hx) => ({ hx, hy }));
    if (rows === 1 ? open.length === row.length : open.length > 0) return rows === 1 ? [] : open;
  }
  return [];
}

/**
 * Where on his house's front a merchant stands at `node`: behind one of its stalls, anywhere else he has room, or
 * not at all, which is before a stall, where his customers stand, and squeezed in beside a part of the house.
 */
export function merchantPlace(
  terrain: TerrainGraph,
  body: ReadonlySet<NodeId>,
  node: NodeId,
): 'counter' | 'open' | 'none' {
  const at = coordsOf(terrain, node);
  const walled = (hx: number): boolean => terrain.inBounds(hx, at.hy) && body.has(terrain.nodeAt(hx, at.hy));
  if (walled(at.hx - 1) || walled(at.hx + 1)) return 'none';
  if (acrossStall(terrain, body, at, 1).length > 0) return 'counter';
  return acrossStall(terrain, body, at, -1).length > 0 ? 'none' : 'open';
}

/** How near in half-cell nodes a customer is once he sees who holds the ground he comes for. Authored value. */
const LOOK_NODES = 6;

/**
 * Bring `customer` to the front of the stall of `body` that `merchant` stands behind on `spot`: straight across from
 * him, or a step aside when somebody else stands there. `inPlace` once the two face each other over it, `none`
 * when he stands behind no stall or the ground before it is full as the customer comes up.
 */
export function walkToCounter(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  body: ReadonlySet<NodeId>,
  merchant: Entity,
  spot: HalfCellNode,
  customer: Entity,
): 'inPlace' | 'underway' | 'none' {
  const across = acrossStall(terrain, body, spot, 1);
  if (across.length === 0) return 'none';
  const aside = across
    .flatMap(({ hx, hy }) => [hx - 1, hx + 1].map((x) => ({ hx: x, hy })))
    .filter((node) => !across.some((other) => isSame(node, other)))
    .filter(({ hx, hy }) => terrain.inBounds(hx, hy) && !body.has(terrain.nodeAt(hx, hy)));
  const nodeOf = (e: Entity): HalfCellNode => {
    const p = world.get(e, Position);
    return nodeOfPosition(p.x, p.y);
  };
  const standing = stationaryOwnedSettlers(world);
  const isFree = ({ hx, hy }: HalfCellNode): boolean => standing.at(hx, hy).every((e) => e === customer);
  const at = nodeOf(customer);
  const isFar = hexDistanceBetween(at.hx, at.hy, spot.hx, spot.hy) > LOOK_NODES;
  const goal = world.tryGet(customer, MoveGoal)?.cell;
  const aim = goal === undefined ? at : coordsOf(terrain, goal);
  if ([...across, ...aside].some((node) => isSame(node, aim)) && (isFar || isFree(aim))) {
    const both = goal === undefined && !world.has(merchant, MoveGoal) && isSame(nodeOf(merchant), spot);
    return both ? 'inPlace' : 'underway';
  }
  const straight = nearestStand(world, ctx, terrain, customer, across);
  const picks = [straight, nearestStand(world, ctx, terrain, customer, aside)];
  const free = picks.find((node) => node !== undefined && isFree(coordsOf(terrain, node)));
  // Whoever holds the ground now may well have left by the time one from afar comes up.
  const node = free ?? (isFar ? straight : undefined);
  if (node === undefined) return 'none';
  redirectRoute(world, customer, node);
  return 'underway';
}

function isSame(a: HalfCellNode, b: HalfCellNode): boolean {
  return a.hx === b.hx && a.hy === b.hy;
}

function coordsOf(terrain: TerrainGraph, node: NodeId): HalfCellNode {
  return { hx: terrain.xOf(node), hy: terrain.yOf(node) };
}
