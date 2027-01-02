import { HaulingCart, MoveGoal, ownerOf } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { ringSearch } from '../../../nav/ring-search.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { routeRegions } from '../../footprint/index.js';
import { forbiddenZoneOf, groundOutsideZone, standsInZone } from '../../forbidden-zone/index.js';
import { endCartLift } from '../../vehicles/hauling-cart.js';
import { anotherSystemOwns } from '../action-owner.js';
import type { PlannerContext } from '../planner/context.js';
import type { PlannerSpacing } from '../planner/spacing.js';
import { isUnreachableGoal, unreachableGoals } from '../unreachable-goals.js';
import { fetchHaulingCart, stowAtCart } from './economy/hauling-cart.js';
import { nearestFreeCell } from './spacing.js';

/** Nodes the search past a wall visits before `e` stays where it is: past the widest brush stroke on open
 *  ground. Performance knob. */
const WAY_OUT_MAX_VISITS = 16384;

/** {@link walkOutOfZone} for an adult, who first takes up a hauling cart he left standing there. */
export function planLeaveZone(plan: PlannerContext, spacing: PlannerSpacing): boolean {
  const { world, ctx, terrain, entity: e, here } = plan;
  if (!leavesZone(world, ctx, terrain, e, here)) return false;
  if (world.tryGet(e, HaulingCart)?.taken === false) {
    endCartLift(world, e);
    if (stowAtCart(plan) || fetchHaulingCart(plan)) return true;
  }
  return walkOutOfZone(world, ctx, terrain, e, here, spacing);
}

/** Walk `e`, standing in its player's forbidden zone, to a free stand by the nearest ground outside it. False
 *  for one the zone does not bind or that stands outside, and for one with no open ground to go to. */
export function walkOutOfZone(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
  spacing: PlannerSpacing,
): boolean {
  const owner = ownerOf(world, e);
  if (owner === undefined || !leavesZone(world, ctx, terrain, e, here)) return false;
  const zone = forbiddenZoneOf(world, terrain, owner);
  if (zone === null) return false;
  const failed = unreachableGoals(world, ctx, e);
  const regions = routeRegions(world, ctx, terrain);
  const serves = (node: NodeId): boolean =>
    !regions.unroutable(here, node) && !isUnreachableGoal(failed, node);
  const exit = zone.exitFrom(here);
  let stand = exit === null ? null : (nearestFreeCell(terrain, exit, spacing, e) ?? exit);
  // The nearest way out may lie behind a wall or a wood, so this search goes only where he can walk.
  if (stand === null || !serves(stand)) {
    const blocked = spacing.blockedCells();
    stand = ringSearch(terrain, here, WAY_OUT_MAX_VISITS, {
      traverse: (node) => !blocked.has(node),
      accept: (node) =>
        !zone.closes(node) && !blocked.has(node) && !spacing.standTaken(node, e) && serves(node),
    });
  }
  if (stand === null) return false;
  spacing.claim(stand);
  world.add(e, MoveGoal, { cell: stand });
  return true;
}

function leavesZone(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
): boolean {
  return (
    standsInZone(world, terrain, e, here) &&
    groundOutsideZone(world, ctx.content, terrain, e, here) !== null &&
    !anotherSystemOwns(world, e)
  );
}
