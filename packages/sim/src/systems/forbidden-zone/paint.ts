import {
  FORBIDDEN_ZONE_BRUSH_MAX,
  FORBIDDEN_ZONE_STROKE_MAX,
  ForbiddenZone,
  forbiddenZoneEntity,
  isValidPlayer,
  MoveGoal,
  ownerOf,
  PathFollow,
  PathRoute,
  Position,
  Settler,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import type { World } from '../../ecs/world.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import type { SystemContext } from '../context.js';
import { stopAtNextNode } from '../movement/nav-state.js';
import { wakeIdle } from '../settlers/planner/idle-replan.js';
import { walkZone } from './bound.js';
import { stampBrush } from './brush.js';
import { cellsHigh, cellsOfRuns, cellsWide, forbiddenZoneOf, runsOfCells } from './view.js';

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
  const wide = cellsWide(terrain);
  const high = cellsHigh(terrain);
  const cells = cellsOfRuns(before, wide * high);
  let changed = false;
  for (const stamp of command.stamps.slice(0, FORBIDDEN_ZONE_STROKE_MAX))
    if (stampBrush(cells, wide, high, stamp.x, stamp.y, radius, closed ? 1 : 0)) changed = true;
  if (!changed) return;
  const runs = runsOfCells(cells);
  if (carrier === null) world.add(world.create(), ForbiddenZone, { player, runs });
  else if (runs.length === 0) world.destroy(carrier);
  else world.mut(carrier, ForbiddenZone).runs = runs;
  recallPeople(world, ctx, terrain, player);
}

/**
 * Have `player`'s people take the changed zone in at once: whoever walks into it on his own stops at his next
 * node and plans afresh, and whoever waits idle looks again, for work the zone closed or opened.
 */
function recallPeople(world: World, ctx: SystemContext, terrain: TerrainGraph, player: number): void {
  const zone = forbiddenZoneOf(world, terrain, player);
  for (const e of world.canonicalQuery(Settler, Position)) {
    if (ownerOf(world, e) !== player) continue;
    wakeIdle(world, e);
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
