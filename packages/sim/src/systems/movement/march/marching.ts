import {
  AttackOrder,
  type BandPlace,
  Engagement,
  PathFollow,
  PathRoute,
  PlayerOrder,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { SIGHT_RADIUS_NODES } from '../../conflict/target-ranges.js';

/**
 * Whether fighter `e`, on a route, is still marching: on an ordered walk no fight has taken him off, or on
 * his way to a target ordered from afar that he has yet to come in sight of. Marching men fit their steps
 * into one another (`traffic.ts`); in a fight each moves for himself and bodies push one another apart.
 */
export function isMarching(world: World, e: Entity): boolean {
  if (!world.has(e, Engagement)) return world.has(e, PlayerOrder);
  return world.has(e, AttackOrder) && stepsAhead(world, e) > SIGHT_RADIUS_NODES;
}

/** The steps still ahead of `e` on its route, 0 for one without a route. */
export function stepsAhead(world: World, e: Entity): number {
  const follow = world.tryGet(e, PathFollow);
  return follow === undefined ? 0 : world.get(e, PathRoute).nodes.length - follow.index;
}

/** The band `e` was ordered off with, whose pace he keeps while he marches. */
export function bandOf(world: World, e: Entity): BandPlace | undefined {
  return (world.tryGet(e, PlayerOrder) ?? world.tryGet(e, AttackOrder))?.band;
}
