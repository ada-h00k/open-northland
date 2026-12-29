import { diplomacyStance, MAX_PLAYERS, mapBriefOf, matchOutcome } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import { HEADQUARTERS_BUILDING_ID } from '../../../readviews/index.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../cadence.js';
import { floodNextOf, type MarchField, marchOverStartGround, NODE_UNITS, UNREACHED } from './start-ground.js';

/** How much longer than the shortest road a way may be and still be one an army would take, in march units
 *  (authored): on magiczny_las it holds an army to the one or two gaps of the wood it would really use, while
 *  in the open it spans about a hundred nodes at the town's edge. */
export const DETOUR = 24 * NODE_UNITS;

/** How near its start's spot a base still counts as standing there, in hex nodes (authored): the size of a
 *  headquarters, so a seat and its enemies measure from one spot and share one flood. */
const AT_START_NODES = 12;

/** How long into a match no road is known yet (authored): time to measure one end a decision ({@link surveyRoads}),
 *  the start of every player and an area to hold. */
export const ROADS_SURVEYED_TICKS = (MAX_PLAYERS + 1) * COMPUTER_DECISION_INTERVAL_TICKS;

/** The road from one enemy to the seat's base over the ground as the map was laid. */
export interface EnemyRoad {
  /** The shortest march from the one to the other. */
  readonly length: number;
  readonly fromBase: MarchField;
  readonly fromEnemy: MarchField;
}

/** The start of a seat whose armies may walk in on another. */
export interface RivalStart extends HalfCellNode {
  readonly player: number;
}

/**
 * Where the armies that may walk in on the seat set out from: the start of every living enemy with a
 * headquarters, or while none has one, of every living enemy, so a map's own guardians count only for want
 * of a rival. The seat knows every start and the static map, so nothing here reads the fog.
 */
export function rivalStarts(world: World, ctx: SystemContext, player: number): RivalStart[] {
  const index = contentIndex(ctx.content);
  const enemies = (mapBriefOf(world)?.seats ?? []).filter(
    (seat) =>
      seat.player !== player &&
      diplomacyStance(world, player, seat.player) === 'enemy' &&
      matchOutcome(world, seat.player) !== 'defeat',
  );
  const settled = enemies.filter((seat) =>
    seat.buildings.some((b) => index.buildings.get(b.buildingType)?.id === HEADQUARTERS_BUILDING_ID),
  );
  return (settled.length > 0 ? settled : enemies).map(({ player, hx, hy }) => ({ player, hx, hy }));
}

/** The roads by land from `player`'s living enemies to its `base`, the shortest first; with an enemy at all,
 *  one more from each of `gathering`, where their armies stand. None in the first {@link ROADS_SURVEYED_TICKS}. The floods behind them are kept for the
 *  match ({@link marchOverStartGround}). */
export function enemyRoads(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  base: HalfCellNode,
  gathering: readonly HalfCellNode[] = [],
): EnemyRoad[] {
  if (ctx.tick < ROADS_SURVEYED_TICKS) return [];
  const spots: HalfCellNode[] = rivalStarts(world, ctx, player);
  if (spots.length === 0) return [];
  const start = mapBriefOf(world)?.seats.find((seat) => seat.player === player);
  const home = start !== undefined && hexDistance(start, base) <= AT_START_NODES ? start : base;
  const fromBase = marchOverStartGround(terrain, home);
  if (fromBase === null) return [];
  const roads: EnemyRoad[] = [];
  for (const spot of [...spots, ...gathering]) {
    const fromEnemy = marchOverStartGround(terrain, spot);
    const length = fromEnemy === null ? UNREACHED : fromBase.lengthAt(fromEnemy.seed);
    if (fromEnemy !== null && length !== UNREACHED) roads.push({ length, fromBase, fromEnemy });
  }
  return roads.sort((a, b) => a.length - b.length);
}

/** The shortest march from `from` to the seed of `field`, node by node, its first `most` nodes; `from` alone where
 *  no march reaches it. */
export function marchTo(
  terrain: TerrainGraph,
  field: MarchField,
  from: NodeId,
  most: number = Number.POSITIVE_INFINITY,
): HalfCellNode[] {
  const road: HalfCellNode[] = [];
  const neighbours: NodeId[] = [];
  let at: NodeId | null = from;
  let length = field.lengthAt(from);
  while (at !== null && road.length < most) {
    road.push({ hx: terrain.xOf(at), hy: terrain.yOf(at) });
    if (length === UNREACHED) break;
    const count = terrain.walkableNeighboursInto(at, neighbours);
    at = null;
    for (let i = 0; i < count; i++) {
      const next = neighbours[i] as NodeId;
      if (field.lengthAt(next) >= length) continue;
      at = next;
      length = field.lengthAt(next);
    }
  }
  return road;
}

/** Until {@link enemyRoads} tells the first road, measure one more of the ends it will read, so that a match's floods
 *  fall one by one on the decisions before; the first to ask after a load pays for all of them. */
export function surveyRoads(
  world: World,
  ctx: SystemContext,
  player: number,
  gathering: readonly HalfCellNode[],
): void {
  if (ctx.tick >= ROADS_SURVEYED_TICKS || ctx.terrain === undefined) return;
  const start = mapBriefOf(world)?.seats.find((seat) => seat.player === player);
  const rivals = rivalStarts(world, ctx, player);
  if (start !== undefined && rivals.length > 0) floodNextOf(ctx.terrain, [start, ...rivals, ...gathering]);
}

/** How much longer than the shortest road the way over `node` is, or null where no march passes it. */
export function detourOver({ length, fromBase, fromEnemy }: EnemyRoad, node: NodeId): number | null {
  const out = fromBase.lengthAt(node);
  const on = fromEnemy.lengthAt(node);
  return out === UNREACHED || on === UNREACHED ? null : Math.max(0, out + on - length);
}

/** How much of an enemy's danger comes over a place `detour` off the shortest of the {@link EnemyRoad}s
 *  `road`, in percent of the `nearest` enemy's straight in: less the longer the road and the way round. */
export function dangerPct(road: EnemyRoad, detour: number, nearest: number): number {
  return Math.floor((100 * nearest * Math.max(0, DETOUR - detour)) / (road.length * DETOUR));
}
