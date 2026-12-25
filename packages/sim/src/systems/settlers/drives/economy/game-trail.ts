import { GameTrail } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity } from '../../../../ecs/world.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import { houseHoldsBody, hunterHouseOf } from '../../../economy/house-game.js';
import { atomicDuration } from '../../../readviews/animations.js';
import { MILITARY_MODE, stanceMode } from '../../../readviews/index.js';
import { hexNodeDistance } from '../../../spatial/metric.js';
import { mergedRecipeOf } from '../../../stores/index.js';
import { markTrailGround, openSpot, trailGround } from '../../../wildlife/house-game.js';
import { atOrWalk, startAtomic } from '../../atomics/start.js';
import type { PlannerContext } from '../../planner/context.js';
import { isUnreachableGoal, unreachableGoals } from '../../unreachable-goals.js';

/** How far (map points) a trail runs from one look at it to the next. */
const NEXT_LOOK_NEAREST_NODES = 6;
const NEXT_LOOK_FARTHEST_NODES = 12;

/**
 * Send the hunter of a hunters' house with no prey and no body on his hands out to look for a trail: he
 * walks from spot to spot of his ground and bends over each, and one of them leads to the next animal his
 * house has coming (`wildlife/house-game.ts`). False when there is no ground to look on, or a body waits.
 */
export function planGameTrail(plan: PlannerContext): boolean {
  const { world, ctx, entity, here } = plan;
  const house = hunterHouseOf(world, ctx, entity);
  if (house === null || stanceMode(world, ctx.content, entity) !== MILITARY_MODE.IGNORE) return false;
  if (houseHoldsBody(world, ctx, house, entity)) return false;
  const atomic = lookAtomic(plan, house);
  if (atomic === undefined) return false;
  const spot = trailSpot(plan, house);
  markTrailGround(world, house, spot !== null);
  if (spot === null) {
    world.remove(entity, GameTrail);
    return false;
  }
  if (world.tryGet(entity, GameTrail)?.spot !== spot) world.add(entity, GameTrail, { spot });
  atOrWalk(world, entity, here, spot, () =>
    startAtomic(
      world,
      entity,
      atomic,
      { kind: 'track' },
      atomicDuration(ctx.content, plan.identity, atomic),
      null,
    ),
  );
  return true;
}

/** The bend he plucks a body with, which he reads a trail with too: no clip of the original's is for it. */
function lookAtomic(plan: PlannerContext, house: Entity): number | undefined {
  const { harvestAtomicByGood } = contentIndex(plan.ctx.content);
  for (const output of mergedRecipeOf(plan.world, plan.ctx, house)?.outputs ?? []) {
    const atomic = harvestAtomicByGood.get(output.goodType);
    if (atomic !== undefined) return atomic;
  }
  return undefined;
}

/** The spot he is already on his way to, while it still serves; else a step on along the trail, or one drawn
 *  anywhere on his ground when he is not out there yet. Null when no spot tried is open. */
function trailSpot(plan: PlannerContext, house: Entity): NodeId | null {
  const { world, ctx, terrain, entity, here } = plan;
  const ground = trailGround(world, ctx, terrain, house, entity);
  if (ground === null) return null;
  const failed = unreachableGoals(world, ctx, entity);
  const serves = (node: NodeId): boolean => {
    const out = hexNodeDistance(terrain, ground.center, node);
    if (out < ground.near || out > ground.far || isUnreachableGoal(failed, node)) return false;
    return plan.limit === null || plan.limit.allowsNode(node);
  };
  const held = world.tryGet(entity, GameTrail)?.spot;
  if (held !== undefined && serves(held)) return held;
  const onward = { center: here, near: NEXT_LOOK_NEAREST_NODES, far: NEXT_LOOK_FARTHEST_NODES };
  return (
    (serves(here) ? openSpot(world, ctx, terrain, onward, here, serves) : null) ??
    openSpot(world, ctx, terrain, ground, here, serves)
  );
}
