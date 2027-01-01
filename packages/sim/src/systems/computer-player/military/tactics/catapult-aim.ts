import {
  diplomacyStance,
  MAX_PLAYERS,
  Settler,
  Vehicle,
  vehicleCommander,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { inFight, seatCatapults } from '../../../ai-shared/military/catapults.js';
import { isRangedFighter } from '../../../ai-shared/military/census.js';
import { isLiveFighter } from '../../../ai-shared/military/points.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import { inBoundsNeighbours } from '../../../conflict/projectile.js';
import { mannedPostOf } from '../../../conflict/tower-post.js';
import { vehicleWeapon } from '../../../conflict/weapons.js';
import type { SystemContext } from '../../../context.js';
import { vehicleAnchor } from '../../../footprint/index.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { playerSeesEntity } from '../../../vision/gates.js';
import { computerProfileOf } from '../../difficulty.js';

// A catapult left to itself shoots the nearest archer. A player who watches it clicks the thick of them, as the
// stone strikes everyone on its landing node and the six around it, his own men too.

/** What a man under the stone is worth (authored): an archer stands still while he shoots, another enemy is
 *  likely to have walked on, and a man of the seat's or an ally's, whom a stone spares no more, is an archer's
 *  loss. */
const ARCHER_WORTH = 2;
const ENEMY_WORTH = 1;
const FRIEND_WORTH = -2;

/** The least a stone has to be worth for a click (authored): two archers. */
const LEAST_WORTH = 2 * ARCHER_WORTH;

/** An enemy archer in the open that the seat sees, and what a stone on him is worth. */
interface Aim {
  readonly man: Entity;
  readonly node: NodeId;
  readonly at: HalfCellNode;
  readonly worth: number;
}

/**
 * The clicks that put the catapults of `player`'s seat on the thick of the enemy's archers: each one with a crew, at
 * no house or tower now and sent at none by `commands`, on the archer in its band whose stone is worth most, a
 * group another catapult is on counting half. Measured with five catapults: the 40 men beside them hold 2 to 5
 * percent more rivals of whom three quarters or more are archers, and 1 percent more of an army half of archers.
 * Costs the enemies' fighters, and only while the seat has a catapult out.
 */
export function catapultAimOrders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  commands: readonly PlayerCommand[],
): PlayerCommand[] {
  if (!computerProfileOf(world, player).catapults.aimed) return [];
  const sent = new Set<Entity>();
  for (const command of commands) if (command.kind === 'attackWithVehicle') sent.add(command.vehicle);
  const catapults = seatCatapults(world, ctx, player).filter((e) => !sent.has(e) && mayAim(world, e));
  if (catapults.length === 0) return [];
  const aims = aimsOf(world, ctx, terrain, player);
  const clicks: PlayerCommand[] = [];
  const taken = new Set<NodeId>();
  for (let i = 0; i < catapults.length && aims.length > 0; i++) {
    const vehicle = catapults[i] as Entity;
    const state = world.get(vehicle, Vehicle);
    const weapon = vehicleWeapon(ctx, state);
    const from = vehicleAnchor(world, vehicle);
    if (weapon === null || from === null) continue;
    let best: Aim | null = null;
    let bestWorth = 0;
    for (const aim of aims) {
      const distance = hexDistance(from, aim.at);
      if (distance < weapon.minRange || distance > weapon.maxRange) continue;
      const worth = taken.has(aim.node) ? Math.floor(aim.worth / 2) : aim.worth;
      if (worth <= bestWorth) continue;
      best = aim;
      bestWorth = worth;
    }
    if (best === null) continue;
    for (const node of struckBy(terrain, best.node)) taken.add(node);
    const target = state.attack?.target;
    if (target?.kind === 'entity' && target.entity === best.man) continue;
    clicks.push({ kind: 'attackWithVehicle', vehicle, target: { kind: 'entity', entity: best.man } });
  }
  return clicks;
}

/** Whether `vehicle` has a man at its beam and is about no house, tower or vehicle. */
function mayAim(world: World, vehicle: Entity): boolean {
  const state = world.get(vehicle, Vehicle);
  if (vehicleCommander(state) === null) return false;
  if (!inFight(world, state)) return true;
  const target = state.attack?.target;
  return target?.kind === 'entity' && world.has(target.entity, Settler);
}

/** Every enemy archer in the open that `player` sees whose stone is worth a click, by ascending player and id. */
function aimsOf(world: World, ctx: SystemContext, terrain: TerrainGraph, player: number): Aim[] {
  const worthAt = new Map<NodeId, number>();
  const archers: { readonly man: Entity; readonly at: HalfCellNode; readonly node: NodeId }[] = [];
  for (let other = 0; other < MAX_PLAYERS; other++) {
    const own = other === player;
    const stance = own ? 'friend' : diplomacyStance(world, player, other);
    if (stance === 'neutral') continue;
    for (const man of ownedFightersOf(world, ctx.content, other)) {
      if (!isLiveFighter(world, man)) continue;
      const at = anchorNodeOf(world, man);
      if (at === null || !terrain.inBounds(at.hx, at.hy) || mannedPostOf(world, ctx, man) !== null) continue;
      if (!own && !playerSeesEntity(world, ctx.fog, player, man)) continue;
      const node = terrain.nodeAt(at.hx, at.hy);
      const archer = stance === 'enemy' && isRangedFighter(world, ctx, man);
      const worth = stance === 'friend' ? FRIEND_WORTH : archer ? ARCHER_WORTH : ENEMY_WORTH;
      worthAt.set(node, (worthAt.get(node) ?? 0) + worth);
      if (archer) archers.push({ man, at, node });
    }
  }
  const aims: Aim[] = [];
  for (const { man, at, node } of archers) {
    let worth = 0;
    for (const struck of struckBy(terrain, node)) worth += worthAt.get(struck) ?? 0;
    if (worth >= LEAST_WORTH) aims.push({ man, at, node, worth });
  }
  return aims;
}

/** The nodes a stone landing on `node` strikes. */
function struckBy(terrain: TerrainGraph, node: NodeId): NodeId[] {
  return [node, ...inBoundsNeighbours(terrain, node)];
}
