import { hexDistanceBetween } from '@open-northland/data';
import { mapBriefOf } from '../../../../components/index.js';
import type { World } from '../../../../ecs/world.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { type Body, bodiesOf } from '../bodies.js';
import type { Raider } from '../defence/threat.js';
import { type MarchField, marchOverStartGround, UNREACHED } from './start-ground.js';

// The enemy soldiers a seat sees near its town, as the bodies they walk in and the way each would take to its
// base. A seat reads no order of another's men: where a body stands is all it goes by.

/** How far along its way to the base a body's road is followed, in hex nodes (authored): past what a tower
 *  reaches from where its crew is still kept. */
const ROAD_NODES = 90;

export interface EnemyBody extends Body<Raider> {
  /** The way its foremost man would take to the seat's base over the ground as the map was laid, a node a
   *  step, from where he stands and {@link ROAD_NODES} on. */
  readonly road: readonly HalfCellNode[];
}

/**
 * The `raiders`, in the bodies they walk in, each with its road to `player`'s start. A man on other land than
 * the start walks in on nobody and is left out. Costs the raiders and a road a body.
 */
export function enemyBodies(
  world: World,
  terrain: TerrainGraph,
  player: number,
  raiders: readonly Raider[],
): EnemyBody[] {
  const start = mapBriefOf(world)?.seats.find((seat) => seat.player === player);
  const fromBase = start === undefined || raiders.length === 0 ? null : marchOverStartGround(terrain, start);
  if (fromBase === null) return [];
  const land = terrain.componentOf(fromBase.seed);
  return bodiesOf(raiders.filter((raider) => raider.component === land)).map(({ men, centre }) => ({
    men,
    centre,
    road: roadOf(terrain, fromBase, men),
  }));
}

/** The road from the man of `men` nearest the base by march, downhill over `fromBase`; his own node alone
 *  where a wood felled since the start stood under him. */
function roadOf(terrain: TerrainGraph, fromBase: MarchField, men: readonly Raider[]): HalfCellNode[] {
  let at: NodeId | null = null;
  let length = Number.POSITIVE_INFINITY;
  for (const { x, y } of men) {
    const node = terrain.nodeAt(x, y);
    if (at !== null && fromBase.lengthAt(node) >= length) continue;
    at = node;
    length = fromBase.lengthAt(node);
  }
  const road: HalfCellNode[] = [];
  const neighbours: NodeId[] = [];
  while (at !== null && road.length < ROAD_NODES) {
    road.push({ hx: terrain.xOf(at), hy: terrain.yOf(at) });
    if (length === UNREACHED) break;
    const count = terrain.walkableNeighboursInto(at, neighbours);
    at = null;
    for (let i = 0; i < count; i++) {
      const next = neighbours[i] as NodeId;
      if (fromBase.lengthAt(next) >= length) continue;
      at = next;
      length = fromBase.lengthAt(next);
    }
  }
  return road;
}

/** How many hex nodes `road` runs before it comes within `reach` of `at`, or null where it never does. */
export function nodesBefore(road: readonly HalfCellNode[], at: HalfCellNode, reach: number): number | null {
  for (let i = 0; i < road.length; i++) {
    const node = road[i] as HalfCellNode;
    if (hexDistanceBetween(node.hx, node.hy, at.hx, at.hy) <= reach) return i;
  }
  return null;
}
