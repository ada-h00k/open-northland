import type { AiOrderOrigin } from '../../components/ai/order.js';
import { ORDER_QUEUE_LIMIT, OrderQueue, Owner, Position, RouteMarch } from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isBattleFighter } from '../readviews/index.js';
import { entityNode } from '../spatial/nodes.js';
import { deferOrderDuringAtomic } from './guards.js';
import { attackMoveUnit, reachableMoveGoal } from './movement.js';
import { orderLeg, patrolLegs } from './route-march.js';

type AttackMoveCommand = Extract<Command, { kind: 'attackMoveUnit' }>;

/** The most points one patrol turns at, as many as a queue holds orders; a point past it is dropped. */
export const PATROL_POINT_LIMIT = ORDER_QUEUE_LIMIT;

/** Carry out an attack-move order: the march to its point, or the patrol it asks for. Returns whether the
 *  order now stands. */
export function orderAttackMove(
  world: World,
  ctx: SystemContext,
  command: AttackMoveCommand,
  origin?: AiOrderOrigin,
): boolean {
  if (command.patrol !== true) return attackMoveUnit(world, ctx, command, origin);
  return patrolUnit(world, ctx, command);
}

/** Whether `command`, lined up behind `e`'s current order, adds its point to the patrol `e` walks. */
export function extendsPatrol(world: World, e: Entity, command: Command): boolean {
  return (
    command.kind === 'attackMoveUnit' &&
    command.patrol === true &&
    world.tryGet(e, RouteMarch)?.patrol === true &&
    !world.has(e, OrderQueue)
  );
}

/**
 * March one owned fighter back and forth between where it stands and the ordered point, each leg an
 * attack-move walked out to its end. A civilian, who would walk the round without defending it, takes no
 * patrol (authored).
 */
function patrolUnit(world: World, ctx: SystemContext, command: AttackMoveCommand): boolean {
  const terrain = ctx.terrain;
  const e = command.entity;
  if (terrain === undefined || !world.has(e, Position) || !world.has(e, Owner)) return false;
  if (!isBattleFighter(world, ctx.content, e)) return false;
  const nodeOf = (x: number, y: number): { hx: number; hy: number } => {
    const at = terrain.coordsOf(reachableMoveGoal(world, ctx, terrain, terrain.nodeAtClamped(x, y)));
    return { hx: at.x, hy: at.y };
  };
  const to = nodeOf(command.x, command.y);
  if (command.queued === true && extendsPatrol(world, e, command)) {
    const { points } = world.mut(e, RouteMarch);
    if (points.length < PATROL_POINT_LIMIT) points.push(to);
    return true;
  }
  if (deferOrderDuringAtomic(world, ctx, e, command)) return true;
  const here = entityNode(world, terrain, e);
  const from = terrain.coordsOf(here);
  orderLeg(world, ctx, e, patrolLegs({ hx: from.x, hy: from.y }, to), here);
  return world.has(e, RouteMarch);
}
