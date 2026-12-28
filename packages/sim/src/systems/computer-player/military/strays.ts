import { hexDistanceBetween, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AttackOrder,
  Engagement,
  Health,
  hasMissionBehaviour,
  PlayerOrder,
  Position,
  Rider,
  Stance,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { colonyGarrisons } from '../../ai-shared/home-roster.js';
import {
  type EnemyGround,
  THREAT_STAND_DOWN_MARGIN_NODES,
  wallSpanOf,
  watchBandOf,
} from '../../ai-shared/military/defence/index.js';
import { mapAiSoldierClaims } from '../../ai-shared/military/ownership.js';
import { marchingMen } from '../../ai-shared/military/settlement-defence.js';
import { towerPostFor } from '../../conflict/tower-post.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { MILITARY_MODE } from '../../readviews/index.js';
import { manhattan } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import { computerProfileOf } from '../difficulty.js';

/**
 * The home army's men whom a chase drew off its own ground ({@link homeGroundOf}) or onto the enemy town's
 * (`enemyGround`): out there they meet the enemy a man at a time, or die to his bows. Only a man who fights
 * or walks ready to is one, and in a `disciplined` seat (`../difficulty.ts`) none whose walk ends back on his
 * own ground: the way from the barracks to a far stand crosses open land, and a man called back from it would
 * walk to and fro and never form up. The marching wave, the other operations, posted men, vehicle crews, map
 * tasks, men on a map script's walk and those a map puts beyond control are not the home army's. A seat whose
 * army `keepsStand` (`muster.ts`) counts a man fighting in the DEFEND stance too, wherever he is: it gives nobody
 * at home that stance, so he is a fresh recruit an alarm drew off before his first order. `owned` holds the
 * seat's standing buildings. Costs the seat's fighters.
 */
export function straysOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  enemyGround: EnemyGround,
  keepsStand: boolean,
): readonly Entity[] {
  let away: ReadonlySet<Entity> | null = null;
  let homeGround: ((x: number, y: number) => boolean) | null = null;
  const { disciplined } = computerProfileOf(world, player).army;
  const strays: Entity[] = [];
  for (const e of ownedFightersOf(world, ctx.content, player)) {
    if (!world.has(e, Position) || world.has(e, Rider) || !fightsOrSeeksOne(world, e)) continue;
    if ((world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) continue;
    const at = entityNode(world, terrain, e);
    const x = terrain.xOf(at);
    const y = terrain.yOf(at);
    homeGround ??= homeGroundOf(world, ctx, terrain, owned);
    const drawnOff = keepsStand && fightsOnGuard(world, e);
    if (!drawnOff && homeGround(x, y) && !enemyGround.holds(x, y)) continue;
    const goal = disciplined ? peacefulWalkGoal(world, terrain, e) : null;
    if (goal !== null && homeGround(goal.x, goal.y) && !enemyGround.holds(goal.x, goal.y)) continue;
    if (towerPostFor(world, ctx, e) !== null) continue;
    if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE)) continue;
    away ??= new Set([
      ...marchingMen(world, player, true),
      ...mapAiSoldierClaims(world, player),
      ...colonyGarrisons(world, player),
    ]);
    if (!away.has(e)) strays.push(e);
  }
  return strays;
}

function fightsOrSeeksOne(world: World, e: Entity): boolean {
  const order = world.tryGet(e, PlayerOrder);
  if (order?.scripted === true) return false;
  return world.has(e, Engagement) || world.has(e, AttackOrder) || order?.attackMove !== undefined;
}

function fightsOnGuard(world: World, e: Entity): boolean {
  return world.has(e, Engagement) && world.tryGet(e, Stance)?.mode === MILITARY_MODE.DEFEND;
}

/** Where a man on an attack-move who has met no fight yet walks to, else null. */
function peacefulWalkGoal(world: World, terrain: TerrainGraph, e: Entity): { x: number; y: number } | null {
  if (world.has(e, Engagement) || world.has(e, AttackOrder)) return null;
  const goal = world.tryGet(e, PlayerOrder)?.attackMove?.goal;
  return goal === undefined ? null : terrain.coordsOf(goal);
}

/** The ground the home army answers for: the watch band of every building in `owned`, with the margin a
 *  chase runs past it. */
export function homeGroundOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  owned: readonly Entity[],
): (x: number, y: number) => boolean {
  const bands = owned.map((e) => {
    const at = entityNode(world, terrain, e);
    const reach =
      watchBandOf(world, ctx, e) + wallSpanOf(world, ctx, terrain, e) + THREAT_STAND_DOWN_MARGIN_NODES;
    return { x: terrain.xOf(at), y: terrain.yOf(at), reach };
  });
  return (x, y) => bands.some((band) => hexDistanceBetween(band.x, band.y, x, y) <= band.reach);
}

/** Call each of `strays` back to the nearest of `homes` on his land on a plain walk, which stops for no fight.
 *  A man already on one is left to it. */
export function strayRecallOrders(
  world: World,
  terrain: TerrainGraph,
  strays: readonly Entity[],
  homes: readonly NodeId[],
): PlayerCommand[] {
  return strays.flatMap((entity): PlayerCommand[] => {
    const order = world.tryGet(entity, PlayerOrder);
    if (order !== undefined && order.attackMove === undefined) return [];
    const at = entityNode(world, terrain, entity);
    const land = terrain.componentOf(at);
    let nearest: NodeId | null = null;
    for (const home of homes) {
      if (terrain.componentOf(home) !== land) continue;
      if (nearest === null || manhattan(terrain, at, home) < manhattan(terrain, at, nearest)) nearest = home;
    }
    if (nearest === null) return [];
    const { x, y } = terrain.coordsOf(nearest);
    return [{ kind: 'moveUnit', entity, x, y }];
  });
}
