import { Carrying, HaulingCart, JobAssignment, MoveGoal, Stranded } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { interactionNodeId } from '../../footprint/interaction.js';
import { isTravelling, redirectRoute } from '../../movement/nav-state.js';
import { isInside } from '../../settlers/indoors.js';
import { manhattan } from '../../spatial/metric.js';
import { parkHaulingCart } from '../../vehicles/hauling-cart.js';
import { isUnclaimed, nodeUnder } from './duty.js';

/**
 * What a husband called home does with his hauling cart (owner's rule). On the road he turns for home at
 * once: with the cart when the home lies nearer to where he was driving than he does, else on foot, the
 * cart parked where he left it, his own and loaded until he is back. A lift, or a load he stands with, he
 * works on first (the planner's load-first rung), which unloads him at the door he has reached. True while
 * he does either, or is on his way with it.
 */
export function settlesCartFirst(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  husband: Entity,
  home: Entity,
): boolean {
  const cart = world.tryGet(husband, HaulingCart);
  if (cart === undefined || isInside(world, husband, home) || !isUnclaimed(world, husband)) return false;
  const door = interactionNodeId(world, ctx, terrain, home);
  if (door === null) return false;
  const here = nodeUnder(world, terrain, husband);
  if (isTravelling(world, husband)) {
    const goal = world.tryGet(husband, MoveGoal)?.cell;
    if (!cart.taken || goal === undefined || goal === door) return false;
    if (!liesOnTheWay(terrain, here, door, goal)) parkHaulingCart(world, ctx, husband);
    redirectRoute(world, husband, door);
    world.remove(husband, Stranded);
    return true;
  }
  if (here === door) return false;
  if (cart.lift !== null || (cart.taken && world.has(husband, Carrying))) return true;
  const post = world.tryGet(husband, JobAssignment)?.workplace;
  const postDoor = post === undefined ? null : interactionNodeId(world, ctx, terrain, post);
  if (cart.taken && (postDoor === null || !liesOnTheWay(terrain, here, door, postDoor)))
    parkHaulingCart(world, ctx, husband);
  return false;
}

/** Whether `stop` lies nearer to `goal` than `here` does. */
function liesOnTheWay(terrain: TerrainGraph, here: NodeId, stop: NodeId, goal: NodeId): boolean {
  return manhattan(terrain, stop, goal) < manhattan(terrain, here, goal);
}
