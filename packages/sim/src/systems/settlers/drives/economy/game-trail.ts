import { GameBar, GameTrail, TrailGround } from '../../../../components/index.js';
import type { Entity } from '../../../../ecs/world.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import { finishedHouseGame, houseHoldsBody, hunterHouseOf } from '../../../economy/house-game.js';
import { liveFlagOf } from '../../../economy/work-flag.js';
import { interactionCellOf } from '../../../footprint/interaction.js';
import { atomicDuration } from '../../../readviews/animations.js';
import { MILITARY_MODE, stanceMode } from '../../../readviews/index.js';
import { gameSignAtNode } from '../../../spatial/game-signs.js';
import { hexNodeDistance } from '../../../spatial/metric.js';
import { entityNode } from '../../../spatial/nodes.js';
import { assignedWorkers } from '../../../stores/assigned-workers.js';
import {
  GAME_LEASH_NODES,
  openSpot,
  type Ring,
  spotsIn,
  TRAIL_BUILDING_CLEARANCE_NODES,
  TRAIL_NEAREST_NODES,
} from '../../../wildlife/trail-survey.js';
import { atOrWalk, startAtomic } from '../../atomics/start.js';
import type { PlannerContext } from '../../planner/context.js';
import { isUnreachableGoal, unreachableGoals } from '../../unreachable-goals.js';

/** How far (map points) from one sign the next is set. */
const NEXT_SIGN_NEAREST_NODES = 16;
const NEXT_SIGN_FARTHEST_NODES = 26;
/** How far (map points) from a flag of his own, which stands in for the house, a hunter sets them. */
const FLAG_TRAIL_NODES = 20;
/** How far (map points) apart the hunters of one house work, while their ground leaves room. */
const HUNTERS_APART_NODES = 24;

/**
 * Send the hunter of a hunters' house with no prey and no body on his hands out to work for his next animal:
 * he walks from spot to spot of his ground and sets a snare or reads a track on each, until they lead him to
 * one (`wildlife/house-game.ts`). False when there is no ground to work, or a body waits.
 */
export function planGameTrail(plan: PlannerContext): boolean {
  const { world, ctx, entity, here } = plan;
  const house = hunterHouseOf(world, ctx, entity);
  if (house === null || stanceMode(world, ctx.content, entity) !== MILITARY_MODE.IGNORE) return false;
  if (houseHoldsBody(world, ctx, house, entity)) return false;
  const signs = finishedHouseGame(world, ctx, house)?.signs ?? [];
  const held = world.tryGet(entity, GameTrail);
  const spot = trailSpot(plan, house, held?.spot ?? null);
  const sign = held !== undefined && held.spot === spot ? held.sign : nextSign(plan, signs.length);
  if (held === undefined || held.spot !== spot) world.add(entity, GameTrail, { spot, sign, bends: 0 });
  const atomic = signs[sign]?.atomic;
  if (spot === null || atomic === undefined) return false;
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

/** The kinds of sign take turns, so that he sets as many snares as he reads tracks; the first is chance. */
function nextSign({ world, ctx, entity }: PlannerContext, kinds: number): number {
  const last = world.tryGet(entity, GameBar)?.lastSign;
  return last === undefined ? ctx.rng.int(Math.max(1, kinds)) : (last + 1) % Math.max(1, kinds);
}

/** The spot he is already on his way to, `held`, while it still serves; else one a step on from here, or drawn
 *  anywhere on his ground when he is not out there yet. Null when no spot tried serves. */
function trailSpot(plan: PlannerContext, house: Entity, held: NodeId | null): NodeId | null {
  const { world, ctx, terrain, entity, here } = plan;
  const ground = groundOf(plan, house);
  if (ground === null) return null;
  const failed = unreachableGoals(world, ctx, entity);
  const serves = (node: NodeId): boolean => {
    const out = hexNodeDistance(terrain, ground.center, node);
    if (out < ground.near || out > ground.far || isUnreachableGoal(failed, node)) return false;
    return plan.limit === null || plan.limit.allowsNode(node);
  };
  if (held !== null && serves(held)) return held;
  if (ground.spots === null)
    return openSpot(world, ctx, terrain, ground, TRAIL_BUILDING_CLEARANCE_NODES, serves);
  // From one surveyed spot to the next, so that no string of short steps leads him past a far ford.
  const open = ground.spots.filter(serves);
  const step = { center: here, near: NEXT_SIGN_NEAREST_NODES, far: NEXT_SIGN_FARTHEST_NODES };
  const onward = spotsIn(world, ctx, terrain, step, open);
  const near = onward.length > 0 ? onward : open;
  const others = colleaguesSpots(plan, house);
  const apart = (node: NodeId, nodes: number): boolean =>
    others.every((spot) => hexNodeDistance(terrain, spot, node) >= nodes);
  const fresh = near.filter(
    (node) => apart(node, 1) && !gameSignAtNode(world, terrain.xOf(node), terrain.yOf(node)),
  );
  const alone = fresh.filter((node) => apart(node, HUNTERS_APART_NODES));
  const drawn = alone.length > 0 ? alone : fresh.length > 0 ? fresh : near;
  return drawn[ctx.rng.int(Math.max(1, drawn.length))] ?? null;
}

/** Where the other hunters of `house` are working or on their way to. */
function colleaguesSpots(plan: PlannerContext, house: Entity): NodeId[] {
  const { world, entity } = plan;
  const spots: NodeId[] = [];
  for (const other of assignedWorkers(world, house)) {
    const spot = other === entity ? null : (world.tryGet(other, GameTrail)?.spot ?? null);
    if (spot !== null) spots.push(spot);
  }
  return spots;
}

/** The ring a hunter sets his signs in and the spots of its survey, null for a flag's ground, which has
 *  none. */
interface TrailRing extends Ring {
  readonly spots: readonly NodeId[] | null;
}

/** Where he sets them: round the flag he was given, else out past the town where the last survey of
 *  `house` led; null before the first. */
function groundOf(plan: PlannerContext, house: Entity): TrailRing | null {
  const { world, ctx, terrain, entity } = plan;
  const flag = liveFlagOf(world, entity);
  if (flag !== undefined) {
    const center = entityNode(world, terrain, flag.flag);
    const far = Math.min(FLAG_TRAIL_NODES, flag.radius);
    return { center, near: 0, far, spots: null };
  }
  const center = interactionCellOf(world, ctx, terrain, house);
  const surveyed = world.tryGet(house, TrailGround);
  if (center === null || surveyed === undefined) return null;
  const { spots, reach } = surveyed;
  return { center, near: TRAIL_NEAREST_NODES, far: reach - GAME_LEASH_NODES, spots };
}
