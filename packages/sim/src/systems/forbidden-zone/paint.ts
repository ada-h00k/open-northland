import {
  FORBIDDEN_ZONE_BRUSH_MAX,
  FORBIDDEN_ZONE_STROKE_MAX,
  ForbiddenZone,
  forbiddenZoneEntity,
  isValidPlayer,
  MoveGoal,
  ownerOf,
  PathFollow,
  PathRequest,
  PathRoute,
  PlayerOrder,
  Position,
  Settler,
  Stranded,
  UnreachableGoals,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { stopAtNextNode } from '../movement/nav-state.js';
import { wakeIdle } from '../settlers/planner/idle-replan.js';
import { walkZone } from './bound.js';
import { stampBrush } from './brush.js';
import { forbiddenZoneOf, nodesOfRuns, runsOfNodes } from './view.js';

/** Close or open the ground under one stroke - see the command doc. A stroke that changes nothing writes
 *  nothing. */
export function paintForbiddenZone(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'paintForbiddenZone' }>,
): void {
  const { terrain } = ctx;
  const { player, closed } = command;
  if (terrain === undefined || !isValidPlayer(player) || !Number.isFinite(command.radius)) return;
  const radius = Math.min(FORBIDDEN_ZONE_BRUSH_MAX, Math.max(0, Math.trunc(command.radius)));
  const carrier = forbiddenZoneEntity(world, player);
  const before = carrier === null ? [] : world.get(carrier, ForbiddenZone).runs;
  const nodes = nodesOfRuns(before, terrain.nodeCount);
  const brush = { radius, shape: command.shape };
  let changed = false;
  for (const stamp of command.stamps.slice(0, FORBIDDEN_ZONE_STROKE_MAX))
    if (stampBrush(nodes, terrain.width, terrain.height, stamp, brush, closed ? 1 : 0)) changed = true;
  if (!changed) return;
  const runs = runsOfNodes(nodes);
  if (carrier === null) world.add(world.create(), ForbiddenZone, { player, runs });
  else if (runs.length === 0) world.destroy(carrier);
  else world.mut(carrier, ForbiddenZone).runs = runs;
  recallPeople(world, ctx, terrain, player, closed);
}

/**
 * Have `player`'s people take the changed zone in at once: whoever walks into it on his own stops at his next
 * node and plans afresh, and whoever waits idle looks again, for work the zone closed or opened. A stroke
 * that opened ground drops the refusals it may have been the cause of.
 */
function recallPeople(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  closed: boolean,
): void {
  const zone = forbiddenZoneOf(world, ctx.content, terrain, player);
  for (const e of world.canonicalQuery(Settler, Position)) {
    if (ownerOf(world, e) !== player) continue;
    wakeIdle(world, e);
    if (!closed) forgetRefusals(world, e);
    if (zone === null || walkZone(world, ctx.content, terrain, e) === null) continue;
    const goal = world.tryGet(e, MoveGoal)?.cell;
    const index = world.tryGet(e, PathFollow)?.index;
    const stops = world.tryGet(e, PathRoute)?.nodes;
    const enters =
      (goal !== undefined && zone.closes(goal)) ||
      (index !== undefined && stops !== undefined && zone.crossedBy(stops, Math.max(0, index - 1)));
    if (enters) stopAtNextNode(world, e);
  }
}

/** Have `e` try again what it was refused, rather than wait out the refusal's memory. */
function forgetRefusals(world: World, e: Entity): void {
  world.remove(e, UnreachableGoals);
  world.remove(e, Stranded);
  if (world.tryGet(e, PathRequest)?.failed === true && !world.has(e, PlayerOrder)) stopAtNextNode(world, e);
}
