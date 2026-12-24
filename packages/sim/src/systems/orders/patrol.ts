import type { MapNode } from '@open-northland/data';
import type { AiOrderOrigin } from '../../components/ai/order.js';
import {
  DeferredOrder,
  type March,
  OrderQueue,
  Owner,
  Position,
  RouteMarch,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { isBattleFighter } from '../readviews/index.js';
import { entityNode } from '../spatial/nodes.js';
import { deferOrderDuringAtomic } from './guards.js';
import { attackMoveUnit, reachableMoveGoal } from './movement.js';
import { queueChangedHands } from './queued.js';
import { addPatrolPoint, orderLeg, patrolLegs } from './route-march.js';

type AttackMoveCommand = Extract<Command, { kind: 'attackMoveUnit' }>;

/**
 * Carry out an attack-move order: the march to its point, or the patrol it asks for, which marches one
 * owned fighter back and forth between where it stands and the point, each leg an attack-move walked out
 * to its end. A civilian, who would walk the round without defending it, takes no patrol (authored); a
 * patrol to the fighter's own spot is no round and only marches there. A patrol leaves its band, `march`:
 * a band trades places on arrival, and a round leads each man to his own. Returns whether the order now
 * stands.
 */
export function orderAttackMove(
  world: World,
  ctx: SystemContext,
  command: AttackMoveCommand,
  origin?: AiOrderOrigin,
  march?: March,
): boolean {
  const terrain = ctx.terrain;
  if (command.patrol !== true || terrain === undefined) {
    return attackMoveUnit(world, ctx, command, origin, march);
  }
  const e = command.entity;
  if (!world.has(e, Position) || !world.has(e, Owner) || !isBattleFighter(world, ctx.content, e))
    return false;
  const here = entityNode(world, terrain, e);
  const goal = patrolGoal(world, ctx, terrain, command);
  if (goal === here) return attackMoveUnit(world, ctx, command, origin, march);
  if (deferOrderDuringAtomic(world, ctx, e, command)) return true;
  orderLeg(world, ctx, e, patrolLegs(pointOf(terrain, here), pointOf(terrain, goal)), here);
  return world.has(e, RouteMarch);
}

/** Whether `command`, lined up behind `e`'s current order, adds its point to the patrol `e` walks. An order
 *  parked since is the one it lines up behind instead. */
export function extendsPatrol(world: World, e: Entity, command: Command): boolean {
  return (
    command.kind === 'attackMoveUnit' &&
    command.patrol === true &&
    world.tryGet(e, RouteMarch)?.patrol === true &&
    !world.has(e, OrderQueue) &&
    !world.has(e, DeferredOrder)
  );
}

/** Add the point of `command`, lined up behind a patrol, to that round, which goes on undisturbed; false
 *  when the fighter walks none. */
export function joinPatrol(world: World, ctx: SystemContext, command: AttackMoveCommand): boolean {
  const terrain = ctx.terrain;
  if (terrain === undefined || !extendsPatrol(world, command.entity, command)) return false;
  const point = pointOf(terrain, patrolGoal(world, ctx, terrain, command));
  addPatrolPoint(world.mut(command.entity, RouteMarch), point);
  return true;
}

/** Take the points queued first behind the patrol `e` just set out on onto its round: a queue left standing
 *  would end the patrol. */
export function joinQueuedPoints(world: World, ctx: SystemContext, e: Entity): void {
  const queue = world.tryGet(e, OrderQueue);
  if (queue === undefined || world.tryGet(e, RouteMarch)?.patrol !== true) return;
  if (queueChangedHands(world, OrderQueue, e)) return;
  const { owner } = queue;
  const orders = [...queue.orders];
  world.remove(e, OrderQueue);
  while (orders[0]?.kind === 'attackMoveUnit' && joinPatrol(world, ctx, orders[0])) orders.shift();
  if (orders.length > 0) world.add(e, OrderQueue, { orders, owner });
}

function patrolGoal(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  command: AttackMoveCommand,
): NodeId {
  return reachableMoveGoal(world, ctx, terrain, terrain.nodeAtClamped(command.x, command.y));
}

function pointOf(terrain: TerrainGraph, node: NodeId): MapNode {
  const { x, y } = terrain.coordsOf(node);
  return { hx: x, hy: y };
}
