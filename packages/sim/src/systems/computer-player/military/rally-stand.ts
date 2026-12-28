import { deathRecords } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, hexDistance, nodeManhattan } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { holdAreaOf } from '../../ai-shared/hold-ground.js';
import { seatRaiders } from '../../ai-shared/military/defence/index.js';
import { seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import { anchorNodeOf, towardNode } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { rallyNodeOf } from '../../orders/rally-point.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { seatBarracksOf, seatBaseOf } from '../base.js';
import { enemiesSurround } from '../build-order/ground/front.js';
import { computerProfileOf } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';
import { nearestEnemyBuilding } from '../sea-route.js';
import { forecastAttackOrigin } from './deadline.js';
import { isLiveFighter, unitPoints } from './points.js';
import { type StandGround, templeStationToward } from './temple-station.js';
import { towerStandToward } from './tower-stand.js';

/** How far the wanted stand may drift from the planted flag before the seat moves it, in hex nodes
 *  (authored): the stand shifts a few nodes with every tower manned or lost, and an army called to a new
 *  flag each time never forms a wave. */
const RALLY_MOVE_SLACK_NODES = 16;

/**
 * Where `player`'s seat keeps its barracks' rally flag (owner ruling: the barracks stands by the base and
 * the army gathers on the side the attacks come from, under the towers). The side is where its forecast
 * attacks set out from, else for a seat that plays for an area that area, where its army goes next and comes
 * home from, else its nearest believed enemy building when that stands on the barracks' own land: a rival
 * only ships reach names no side, and the army stays by the door its landings sail from.
 * The stand is the one under the manned towers facing the side ({@link towerStandToward}), and the
 * settlement's edge toward it while no tower is manned and the edge is open ground of that land, off the
 * enemy's ground: a rival living next door leaves the army by the door. A seat that plays for an area stands
 * out of every enemy house's bows besides. A seat with a temple keeps the flag inside its reach, on the spot
 * of it nearest that stand (owner ruling: the waiting army stands blessed, its hitpoints past their max),
 * even past its towers' reach. Null with no stand, without a base, while enemies surround a seat with no area
 * to play for, and for a `disciplined` seat (`../difficulty.ts`) while the stand is
 * {@link overrun}.
 */
function rallyStandOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  door: NodeId,
  ground: StandGround,
): NodeId | null {
  const base = seatBaseOf(world, ctx, player);
  const baseAt = base === null ? null : anchorNodeOf(world, base);
  if (baseAt === null) return null;
  const held = seatPlaysForGround(world, player) ? holdAreaOf(world, ctx, player) : null;
  if (held === null && enemiesSurround(world, player, baseAt)) return null;
  const side =
    forecastAttackOrigin(world, ctx, player) ??
    held?.point ??
    landRivalOf(world, ctx, terrain, player, baseAt, door);
  if (side === null) return null;
  const stand = frontStandOf(world, ctx, terrain, owned, baseAt, side, door, ground);
  if (stand === null || (held !== null && underEnemyBows(terrain, ground, stand))) return null;
  const at = templeStationToward(terrain, ground, stand) ?? stand;
  const given = computerProfileOf(world, player).army.disciplined && overrun(world, ctx, terrain, player, at);
  return given ? null : at;
}

/** How near a stand, in hex nodes, a fighter counts as standing at it (authored): two bow reaches. */
const OVERRUN_NODES = 40;
/** The fewest enemies that overrun a stand (authored): a raid's band; fewer are the home defence's to chase. */
const OVERRUN_RAIDERS = 4;

/** How many soldiers the seat may lose at a stand within how long before it gives the stand up (authored): past
 *  a chance kill, and long enough for the enemy who stands near it to be answered or to move on. */
const FALLEN_AT_STAND = 5;
const FALLEN_MEMORY_TICKS = minutesToTicks(6);

/**
 * Whether the enemies the seat sees at `stand` outweigh its own men there, or its soldiers have been falling
 * there of late: two towns grown together may gather their armies within sight of each other. The barracks sends
 * each man it arms to the flag by himself, so a flag left there feeds the enemy the army one at a time; gathered
 * at the door it meets him whole. Costs the seat's death records, the enemies it sees and, with enough of them
 * there, its own fighters.
 */
function overrun(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  stand: NodeId,
): boolean {
  const at = { hx: terrain.xOf(stand), hy: terrain.yOf(stand) };
  const fallen = deathRecords(world, player).filter(
    (d) =>
      d.kind === 'soldier' &&
      d.at !== undefined &&
      ctx.tick - d.tick < FALLEN_MEMORY_TICKS &&
      hexDistance(d.at, at) <= OVERRUN_NODES,
  ).length;
  if (fallen >= FALLEN_AT_STAND) return true;
  const raiders = seatRaiders(world, ctx, terrain, player).filter(
    (r) => hexDistance({ hx: r.x, hy: r.y }, at) <= OVERRUN_NODES,
  );
  if (raiders.length < OVERRUN_RAIDERS) return false;
  let balance = 0;
  for (const { entity } of raiders) balance += unitPoints(world, ctx, entity);
  for (const e of ownedFightersOf(world, ctx.content, player)) {
    const node = isLiveFighter(world, e) ? anchorNodeOf(world, e) : null;
    if (node !== null && hexDistance(node, at) <= OVERRUN_NODES) balance -= unitPoints(world, ctx, e);
  }
  return balance > 0;
}

/** The stand on the side the attacks come from, before a temple draws it in. */
function frontStandOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  owned: readonly Entity[],
  baseAt: HalfCellNode,
  side: HalfCellNode,
  door: NodeId,
  ground: StandGround,
): NodeId | null {
  const underTowers = towerStandToward(world, ctx, terrain, owned, baseAt, side, door, ground);
  if (underTowers !== null) return underTowers;
  const edge = settlementEdgeToward(world, owned, baseAt, side);
  const node = terrain.nodeAtClamped(edge.hx, edge.hy);
  if (onEnemyGround(terrain, ground, node)) return null;
  return terrain.isWalkable(node) && terrain.componentOf(node) === terrain.componentOf(door) ? node : null;
}

function onEnemyGround(terrain: TerrainGraph, { enemyGround }: StandGround, node: NodeId): boolean {
  return enemyGround.holds(terrain.xOf(node), terrain.yOf(node));
}

function underEnemyBows(terrain: TerrainGraph, { enemyGround }: StandGround, node: NodeId): boolean {
  return enemyGround.reaches(terrain.xOf(node), terrain.yOf(node));
}

/**
 * The orders that keep the seat's rally flag on {@link rallyStandOf}: plant it, move it once the stand has
 * drifted past {@link RALLY_MOVE_SLACK_NODES} or the flag has come to lie on the enemy's ground, and take it
 * away when the seat has no stand. The sim snaps
 * the flag to legal ground or refuses the order, which the next decision asks again.
 */
export function rallyOrders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  ground: StandGround,
): readonly PlayerCommand[] {
  const barracks = seatBarracksOf(world, ctx, player);
  if (barracks === null) return [];
  const door = interactionCell(world, ctx, terrain, barracks);
  const stand = rallyStandOf(world, ctx, terrain, player, owned, door, ground);
  const planted = rallyNodeOf(world, terrain, barracks);
  if (stand === null) return planted === undefined ? [] : [{ kind: 'clearRallyPoint', building: barracks }];
  const want = terrain.coordsOf(stand);
  if (planted !== undefined && !onEnemyGround(terrain, ground, planted)) {
    const at = terrain.coordsOf(planted);
    if (hexDistance({ hx: at.x, hy: at.y }, { hx: want.x, hy: want.y }) <= RALLY_MOVE_SLACK_NODES) return [];
  }
  return [{ kind: 'setRallyPoint', building: barracks, x: want.x, y: want.y }];
}

/** The node of the believed enemy building nearest `base`, when it stands on `door`'s land; else null. */
function landRivalOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  base: HalfCellNode,
  door: NodeId,
): HalfCellNode | null {
  const rival = nearestEnemyBuilding(world, ctx, player, base)?.node;
  if (rival === undefined) return null;
  const sameLand =
    terrain.componentOf(terrain.nodeAtClamped(rival.hx, rival.hy)) === terrain.componentOf(door);
  return sameLand ? rival : null;
}

/** How far past the settlement's front-most building its edge toward the enemy lies, in Manhattan nodes
 *  (authored): on the edge, never a whole reach out from it. */
const EDGE_STEP_NODES = 8;

/**
 * The settlement's edge toward `target`: the seat's building nearest it (the lowest id on a tie, `owned`
 * walking ascending), or `anchor` while none has a node, pushed {@link EDGE_STEP_NODES} toward it.
 */
function settlementEdgeToward(
  world: World,
  owned: readonly Entity[],
  anchor: HalfCellNode,
  target: HalfCellNode,
): HalfCellNode {
  let edge = anchor;
  let edgeDistance = Number.POSITIVE_INFINITY;
  for (const e of owned) {
    const node = anchorNodeOf(world, e);
    if (node === null) continue;
    const distance = nodeManhattan(node, target);
    if (distance < edgeDistance) {
      edge = node;
      edgeDistance = distance;
    }
  }
  return towardNode(edge, target, EDGE_STEP_NODES);
}
