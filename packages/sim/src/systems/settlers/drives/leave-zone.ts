import {
  FamilyDuty,
  HaulingCart,
  JobAssignment,
  MoveGoal,
  ownerOf,
  Residence,
  Resting,
  Rider,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { ringSearch } from '../../../nav/ring-search.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { interactionNodeId } from '../../footprint/interaction.js';
import { type ForbiddenZoneView, zoneBinding } from '../../forbidden-zone/index.js';
import { personJobOf } from '../../readviews/people/stage.js';
import { confinedJob, type NavigationLimit, networkLimitAt } from '../../signposts/index.js';
import { endCartLift } from '../../vehicles/hauling-cart.js';
import { divertsErrand } from '../action-owner.js';
import type { PlannerContext } from '../planner/context.js';
import type { PlannerSpacing } from '../planner/spacing.js';
import { isUnreachableGoal, noteUnreachableGoal, unreachableGoals } from '../unreachable-goals.js';
import { fetchHaulingCart, stowAtCart } from './economy/hauling-cart.js';
import { nearestFreeCell } from './spacing.js';

/** Nodes the search for a better way out than the nearest one visits. Performance knob. */
const WAY_OUT_MAX_VISITS = 4096;

/** {@link walkOutOfZone} for an adult, who first takes up a hauling cart he left standing there. */
export function planLeaveZone(plan: PlannerContext, spacing: PlannerSpacing): boolean {
  const { world, ctx, terrain, entity: e, here } = plan;
  if (zoneToLeave(world, ctx, terrain, e, here) === null) return false;
  if (world.tryGet(e, HaulingCart)?.taken === false) {
    endCartLift(world, e);
    if (stowAtCart(plan) || fetchHaulingCart(plan)) return true;
  }
  return walkOutOfZone(world, ctx, terrain, e, here, spacing);
}

/** Walk `e`, held by its player's forbidden zone, to a free stand on the ground nearest it that is not. False
 *  for one the zone does not hold, and for one with no such ground to go to. */
export function walkOutOfZone(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
  spacing: PlannerSpacing,
): boolean {
  const zone = zoneToLeave(world, ctx, terrain, e, here);
  const stand = zone === null ? null : standOutside(world, ctx, terrain, e, here, zone, spacing);
  if (stand === null) return false;
  spacing.claim(stand);
  world.add(e, MoveGoal, { cell: stand });
  return true;
}

function zoneToLeave(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
): ForbiddenZoneView | null {
  const zone = zoneBinding(world, ctx.content, terrain, e);
  if (zone?.holds(here) !== true || world.has(e, Rider) || divertsErrand(world, e)) return null;
  // A couple at home finishes what it began; called home, either leaves as anyone does.
  return world.has(e, FamilyDuty) && world.has(e, Resting) ? null : zone;
}

/** Where `e` walks out of `zone` to: near his closest exit when that lies by his signposts and his work or home
 *  is in reach from there, else the closest that does, else any. */
function standOutside(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
  zone: ForbiddenZoneView,
  spacing: PlannerSpacing,
): NodeId | null {
  const failed = unreachableGoals(world, ctx, e);
  // A search from here that found no stand is not run again until he forgets it.
  if (isUnreachableGoal(failed, here)) return null;
  const edge = zone.exitFrom(here);
  if (edge === null) return null;
  const seat = seatOutside(world, ctx, terrain, e, zone);
  const network = signpostsAt(world, ctx, terrain, e, here);
  const serves = (node: NodeId): boolean =>
    !zone.holds(node) && zone.joinsUnzoned(here, node) && !isUnreachableGoal(failed, node);
  const servesWell = (node: NodeId): boolean =>
    serves(node) && (seat === null || zone.mayWalk(node, seat)) && network?.allowsNode(node) !== false;
  const near = nearestFreeCell(terrain, edge, spacing, e, servesWell);
  if (near !== null) return near;
  const blocked = spacing.blockedCells();
  let fallback: NodeId | null = null;
  const well = ringSearch(terrain, edge, WAY_OUT_MAX_VISITS, {
    accept: (node) => {
      if (blocked.has(node) || spacing.standTaken(node, e) || !serves(node)) return false;
      if (servesWell(node)) return true;
      fallback ??= node;
      return false;
    },
  });
  const stand = well ?? fallback;
  if (stand === null) noteUnreachableGoal(world, ctx, e, here);
  return stand;
}

/** The ground the signposts cover round `here`, so that `e` finds his way back to what he does there once the
 *  zone is lifted; null for a trade they do not confine. */
function signpostsAt(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
): NavigationLimit | null {
  const player = ownerOf(world, e);
  if (player === undefined || !confinedJob(ctx.content, personJobOf(world, ctx.content, e))) return null;
  return networkLimitAt(world, terrain, player, terrain.xOf(here), terrain.yOf(here));
}

/** The door of `e`'s workplace, or else his home, that lies outside `zone`; null for a settler with neither. */
function seatOutside(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  zone: ForbiddenZoneView,
): NodeId | null {
  for (const seat of [world.tryGet(e, JobAssignment)?.workplace, world.tryGet(e, Residence)?.home]) {
    const door =
      seat === undefined || !world.isAlive(seat) ? null : interactionNodeId(world, ctx, terrain, seat);
    if (door !== null && !zone.holds(door)) return door;
  }
  return null;
}
