import {
  Building,
  DefenceMode,
  diplomacyStance,
  isScriptedEconomySeat,
  type OperationTarget,
  Owner,
} from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance, nodeManhattan } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { everySettlerOf } from '../../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { buildingCombatClass, shelterCapacityOf } from '../../../readviews/index.js';
import { playerSeesNode } from '../../../vision/gates.js';
import { believedBuildings } from '../../knowledge/intel/index.js';
import {
  BASE_BERTH_COST,
  BASE_BERTH_NODES,
  CLEAR,
  cheapestSquares,
  coveredSquares,
  landSquares,
  STRAIGHT,
  squareOf,
} from './raid-route.js';
import {
  baseOf,
  economyBuildingsOf,
  enemiesOf,
  fighterPointsNear,
  isOpenWorker,
  nodeOfEntity,
  RAID_ECONOMY_BUILDING_VALUE,
  visibleEnemyFighters,
} from './raid-target.js';

// Where the raid of the levels below hard strikes and how it gets there. Every figure is authored.

/** What a worker the seat sees is worth to it, in fighter points: about one short swordsman, so a lone guard
 *  outweighs him. */
const PLAIN_WORKER_VALUE = 100;
/** Half-cell nodes of trip that cost one point of a target's score. */
const PLAIN_NODES_PER_POINT = 4;
/** How far a believed enemy house that can take defence mode, a tower included, shoots over a raid, in map
 *  points from its anchor (authored): the house bow's 29, the walls and a step to spare. */
export const RAID_FIRE_REACH_HEX = 33;

/** One of the enemy's people at work, seen now. */
interface OpenWorker {
  readonly entity: Entity;
  readonly at: HalfCellNode;
}

/** The spots of every enemy house the seat believes shoots at a band near it: a tower's archers, and the
 *  people any house with a defence mode takes in. Costs the enemies' believed buildings. */
export function believedShooters(world: World, ctx: SystemContext, seat: number): HalfCellNode[] {
  const spots: HalfCellNode[] = [];
  for (const owner of enemiesOf(world, seat)) {
    const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
    for (const e of seen) {
      if (!shoots(ctx, world.get(e, Building).buildingType)) continue;
      const at = anchorNodeOf(world, e);
      if (at !== null) spots.push(at);
    }
    for (const b of remembered) if (shoots(ctx, b.buildingType)) spots.push({ hx: b.hx, hy: b.hy });
  }
  return spots;
}

function shoots(ctx: SystemContext, buildingType: number): boolean {
  return (
    buildingCombatClass(ctx, buildingType) === 'tower' || shelterCapacityOf(ctx.content, buildingType) > 0
  );
}

/** Whether `at` lies in the reach of one of `shooters`. */
export function underFire(shooters: readonly HalfCellNode[], at: HalfCellNode): boolean {
  return shooters.some((shooter) => hexDistance(shooter, at) <= RAID_FIRE_REACH_HEX);
}

/** Whether `seat` sees an enemy building in defence mode with `centre` in its reach. Costs the buildings in
 *  defence mode. */
export function alarmedHouseNear(
  world: World,
  ctx: SystemContext,
  seat: number,
  centre: HalfCellNode,
): boolean {
  for (const e of world.query(DefenceMode, Owner)) {
    const other = world.get(e, Owner).player;
    if (other === seat || diplomacyStance(world, seat, other) !== 'enemy') continue;
    const node = anchorNodeOf(world, e);
    if (node === null || hexDistance(node, centre) > RAID_FIRE_REACH_HEX) continue;
    if (playerSeesNode(ctx.fog, seat, node.hx, node.hy)) return true;
  }
  return false;
}

/** `owner`'s people at work whom `seat` sees out in the open, clear of `shooters`, ascending id. Costs the
 *  owner's people. */
export function exposedWorkers(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number,
  shooters: readonly HalfCellNode[],
): OpenWorker[] {
  const seen: OpenWorker[] = [];
  for (const entity of everySettlerOf(world, owner)) {
    if (!isOpenWorker(world, ctx, entity)) continue;
    const at = nodeOfEntity(world, entity);
    if (at !== null && playerSeesNode(ctx.fog, seat, at.hx, at.hy) && !underFire(shooters, at))
      seen.push({ entity, at });
  }
  return seen;
}

/**
 * The best target from `home`: of an enemy player seat (no map-scripted one), a worker `seat` sees out in the
 * open or an enemy economy building it believes stands, on `home`'s land and out of the reach of `shooters`,
 * scored value minus the enemy fighters it sees near and minus trip length; the highest positive score, ties
 * to the lower entity id. Costs the enemies' people, fighters and believed buildings.
 */
export function pickPlainTarget(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  seat: number,
  home: NodeId,
  shooters: readonly HalfCellNode[],
): OperationTarget | null {
  const { x, y } = terrain.coordsOf(home);
  const from = { hx: x, hy: y };
  const land = terrain.componentOf(home);
  const candidates: { entity: Entity; owner: number; at: HalfCellNode; value: number }[] = [];
  for (const owner of enemiesOf(world, seat)) {
    if (isScriptedEconomySeat(world, owner)) continue;
    for (const { entity, at } of exposedWorkers(world, ctx, seat, owner, shooters))
      candidates.push({ entity, owner, at, value: PLAIN_WORKER_VALUE });
    for (const { entity, at } of economyBuildingsOf(world, ctx, seat, owner))
      candidates.push({ entity, owner, at, value: RAID_ECONOMY_BUILDING_VALUE });
  }
  const fighters = visibleEnemyFighters(world, ctx, seat);
  let best: { entity: Entity; owner: number; at: HalfCellNode; score: number } | null = null;
  for (const { entity, owner, at, value } of candidates) {
    if (terrain.componentOf(terrain.nodeAtClamped(at.hx, at.hy)) !== land || underFire(shooters, at))
      continue;
    const trip = Math.floor(nodeManhattan(from, at) / PLAIN_NODES_PER_POINT);
    const score = value - fighterPointsNear(fighters, at) - trip;
    if (score <= 0) continue;
    if (best === null || score > best.score || (score === best.score && entity < best.entity))
      best = { entity, owner, at, score };
  }
  return best === null ? null : { hx: best.at.hx, hy: best.at.hy, entity: best.entity, owner: best.owner };
}

/**
 * The waypoints a band from `home` walks before it strikes `target`, clear of the reach of `shooters`: a
 * cheapest route over the raid's squares (`raid-route.ts`), one in a shooter's reach closed, steps dearer about
 * the target owner's start so the band comes in from the side; then pulled tight to the squares where it must
 * turn. Empty when the way is straight; null when every way crosses a shooter's reach. Approximation: the walk
 * between waypoints is the pathfinder's own and may cut a corner of a reach the waypoints keep clear of.
 */
export function flankRoute(
  world: World,
  terrain: TerrainGraph,
  home: NodeId,
  target: OperationTarget,
  shooters: readonly HalfCellNode[],
): HalfCellNode[] | null {
  const land = landSquares(terrain, terrain.componentOf(home));
  const { x, y } = terrain.coordsOf(home);
  const from = { hx: x, hy: y };
  const to = { hx: target.hx, hy: target.hy };
  const start = squareOf(land, from);
  const goal = squareOf(land, to);
  const under = coveredSquares(
    land,
    shooters.map((at) => ({ at, reach: RAID_FIRE_REACH_HEX })),
  );
  const nodes = land.nodes.map((node, square) => (under[square] === CLEAR ? node : undefined));
  // The home and the target are open whatever covers them.
  nodes[start] = from;
  nodes[goal] = to;
  const base = baseOf(world, target.owner);
  const path = cheapestSquares(
    { columns: land.columns, rows: land.rows, nodes },
    start,
    goal,
    (square) => {
      const at = nodes[square];
      const near = base !== null && at !== undefined && nodeManhattan(at, base) <= BASE_BERTH_NODES;
      return near ? BASE_BERTH_COST : 1;
    },
    () => STRAIGHT,
  );
  if (path === null) return null;
  const waypoints: HalfCellNode[] = [];
  let anchor = 0;
  while (anchor < path.length - 1) {
    let reach = anchor + 1;
    for (let next = path.length - 1; next > reach; next--) {
      if (clearLine(nodes, land.columns, path[anchor] ?? start, path[next] ?? goal)) {
        reach = next;
        break;
      }
    }
    const at = reach < path.length - 1 ? nodes[path[reach] ?? goal] : undefined;
    // A copy: the squares are cached per terrain, and a raid keeps its waypoints in saved state.
    if (at !== undefined) waypoints.push({ hx: at.hx, hy: at.hy });
    anchor = reach;
  }
  return waypoints;
}

/** Whether every square of `nodes` on the straight line between squares `a` and `b` is open. */
function clearLine(
  nodes: readonly (HalfCellNode | undefined)[],
  columns: number,
  a: number,
  b: number,
): boolean {
  const ax = a % columns;
  const ay = Math.floor(a / columns);
  const dx = (b % columns) - ax;
  const dy = Math.floor(b / columns) - ay;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let k = 1; k < steps; k++) {
    const x = ax + Math.floor((2 * dx * k + steps) / (2 * steps));
    const y = ay + Math.floor((2 * dy * k + steps) / (2 * steps));
    if (nodes[y * columns + x] === undefined) return false;
  }
  return true;
}
