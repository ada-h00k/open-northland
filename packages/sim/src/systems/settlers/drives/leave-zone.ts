import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { hasMissionBehaviour, MoveGoal, ownerOf } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { ringSearch } from '../../../nav/ring-search.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { dynamicBlockOverlay, routeRegions } from '../../footprint/index.js';
import { forbiddenZoneOf, tradeZone } from '../../forbidden-zone/index.js';
import { personJobOf } from '../../readviews/people/stage.js';
import { anotherSystemOwns } from '../action-owner.js';
import { isUnreachableGoal, unreachableGoals } from '../unreachable-goals.js';

/** Nodes the search for open ground visits before `e` stays where it is: past the widest brush stroke on
 *  open ground. Performance knob. */
const WAY_OUT_MAX_VISITS = 16384;

/** Walk `e`, standing in its player's forbidden zone, to the nearest ground outside it. False for one the
 *  zone does not bind or that stands outside, and for one with no open ground to go to. */
export function planLeaveZone(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  here: NodeId,
): boolean {
  const owner = ownerOf(world, e);
  if (owner === undefined || forbiddenZoneOf(world, terrain, owner)?.closes(here) !== true) return false;
  // A fighter stands where he was sent, even on an errand that keeps out of the zone.
  const zone = tradeZone(world, ctx.content, terrain, owner, personJobOf(world, ctx.content, e));
  if (zone === null || hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.UNLIMITED_WALK_RANGE)) return false;
  if (anotherSystemOwns(world, e)) return false;
  const blocked = dynamicBlockOverlay(world, ctx, terrain);
  const regions = routeRegions(world, ctx, terrain);
  const land = terrain.componentOf(here);
  const failed = unreachableGoals(world, ctx, e);
  const out = ringSearch(terrain, here, WAY_OUT_MAX_VISITS, {
    accept: (node) =>
      !zone.closes(node) &&
      terrain.isWalkable(node) &&
      !blocked.has(node) &&
      terrain.componentOf(node) === land &&
      !regions.unroutable(here, node) &&
      !isUnreachableGoal(failed, node),
  });
  if (out === null) return false;
  world.add(e, MoveGoal, { cell: out });
  return true;
}
