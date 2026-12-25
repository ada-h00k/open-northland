import { GameTrail, TrailGround } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity } from '../../../../ecs/world.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import { houseHoldsBody, hunterHouseOf } from '../../../economy/house-game.js';
import { liveFlagOf } from '../../../economy/work-flag.js';
import { interactionCellOf } from '../../../footprint/interaction.js';
import { atomicDuration } from '../../../readviews/animations.js';
import { MILITARY_MODE, stanceMode } from '../../../readviews/index.js';
import { hexNodeDistance } from '../../../spatial/metric.js';
import { entityNode } from '../../../spatial/nodes.js';
import { mergedRecipeOf } from '../../../stores/index.js';
import {
  GAME_LEASH_NODES,
  openSpot,
  type Ring,
  TRAIL_BUILDING_CLEARANCE_NODES,
  TRAIL_NEAREST_NODES,
} from '../../../wildlife/trail-survey.js';
import { atOrWalk, startAtomic } from '../../atomics/start.js';
import type { PlannerContext } from '../../planner/context.js';
import { isUnreachableGoal, unreachableGoals } from '../../unreachable-goals.js';

/** How far (map points) a trail runs from one look at it to the next. */
const NEXT_LOOK_NEAREST_NODES = 6;
const NEXT_LOOK_FARTHEST_NODES = 12;
/** How far (map points) from a flag of his own, which stands in for the house, a hunter looks for them. */
const FLAG_TRAIL_NODES = 20;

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
  if (world.tryGet(entity, GameTrail)?.spot !== spot) world.add(entity, GameTrail, { spot });
  if (spot === null) return false;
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
 *  anywhere on his ground when he is not out there yet. Null when no spot tried serves. */
function trailSpot(plan: PlannerContext, house: Entity): NodeId | null {
  const { world, ctx, terrain, entity, here } = plan;
  const ground = groundOf(plan, house);
  if (ground === null) return null;
  const failed = unreachableGoals(world, ctx, entity);
  const serves = (node: NodeId): boolean => {
    const out = hexNodeDistance(terrain, ground.center, node);
    if (out < ground.near || out > ground.far || isUnreachableGoal(failed, node)) return false;
    return plan.limit === null || plan.limit.allowsNode(node);
  };
  const held = world.tryGet(entity, GameTrail)?.spot ?? null;
  if (held !== null && serves(held)) return held;
  const onward = { center: here, near: NEXT_LOOK_NEAREST_NODES, far: NEXT_LOOK_FARTHEST_NODES };
  const next = serves(here) ? openSpot(world, ctx, terrain, onward, ground.clearance, serves) : null;
  if (next !== null) return next;
  if (ground.spots === null) return openSpot(world, ctx, terrain, ground, ground.clearance, serves);
  const open = ground.spots.filter(serves);
  return open[ctx.rng.int(Math.max(1, open.length))] ?? null;
}

/** The ring a hunter looks for trails in, how far from buildings, and the spots of its survey, null for a flag's
 *  ground, which has none. */
interface TrailRing extends Ring {
  readonly clearance: number;
  readonly spots: readonly NodeId[] | null;
}

/** Where he looks for trails: round the flag he was given, else out past the town where the last survey of
 *  `house` led; null before the first. */
function groundOf(plan: PlannerContext, house: Entity): TrailRing | null {
  const { world, ctx, terrain, entity } = plan;
  const flag = liveFlagOf(world, entity);
  if (flag !== undefined) {
    const center = entityNode(world, terrain, flag.flag);
    const far = Math.min(FLAG_TRAIL_NODES, flag.radius);
    return { center, near: 0, far, clearance: TRAIL_BUILDING_CLEARANCE_NODES, spots: null };
  }
  const center = interactionCellOf(world, ctx, terrain, house);
  const surveyed = world.tryGet(house, TrailGround);
  if (center === null || surveyed === undefined) return null;
  const { spots, clearance, reach } = surveyed;
  return { center, near: TRAIL_NEAREST_NODES, far: reach - GAME_LEASH_NODES, clearance, spots };
}
