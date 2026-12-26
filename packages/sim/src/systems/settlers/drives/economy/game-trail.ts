import {
  GameBar,
  GameTrail,
  type GameTrailState,
  TrailGround,
  type WalkDirection,
  WalkFacing,
} from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { HEX_HEADING, type HexHeading } from '../../../../nav/halfcell.js';
import type { NodeId } from '../../../../nav/terrain/index.js';
import { finishedHouseGame, houseHoldsBody, hunterHouseOf } from '../../../economy/house-game.js';
import { liveFlagOf } from '../../../economy/work-flag.js';
import { interactionCellOf } from '../../../footprint/interaction.js';
import {
  faceAlong,
  INITIAL_WALK_DIRECTION,
  walkOfHexHeading,
  walkTurnSteps,
} from '../../../movement/turning.js';
import { atomicDuration } from '../../../readviews/animations.js';
import { MILITARY_MODE, stanceMode } from '../../../readviews/index.js';
import { gameSignAtNode } from '../../../spatial/game-signs.js';
import { hexNodeDistance } from '../../../spatial/metric.js';
import { entityNode } from '../../../spatial/nodes.js';
import { assignedWorkers } from '../../../stores/assigned-workers.js';
import {
  flagSpots,
  GAME_LEASH_NODES,
  type Ring,
  spotsIn,
  TRAIL_NEAREST_NODES,
} from '../../../wildlife/trail-survey.js';
import { atOrWalk, startAtomic } from '../../atomics/start.js';
import type { PlannerContext } from '../../planner/context.js';
import { isUnreachableGoal, unreachableGoals } from '../../unreachable-goals.js';

/** How far (map points) from one sign the next is set. */
const NEXT_SIGN_NEAREST_NODES = 16;
const NEXT_SIGN_FARTHEST_NODES = 26;
/** How far (map points) apart the hunters of one house work, while their ground leaves room. */
const HUNTERS_APART_NODES = 24;
/** How often (percent) the next sign is of the last one's kind again. */
const SAME_SIGN_PCT = 40;

const PERCENT = 100;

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
  const trail: Readonly<GameTrailState> =
    held?.spot === spot ? held : { spot, sign: nextSign(plan, signs.length), bends: 0, back: false };
  if (trail !== held) world.add(entity, GameTrail, trail);
  const kind = signs[trail.sign];
  if (spot === null || kind === undefined) return false;
  atOrWalk(world, entity, here, spot, () => {
    if (kind.headings.length > 0) lookNext(world, entity, trail, kind.headings);
    const ticks = atomicDuration(ctx.content, plan.identity, kind.atomic);
    startAtomic(world, entity, kind.atomic, { kind: 'track' }, ticks, null);
  });
  return true;
}

/** Turn `hunter` to the next of his sign's `headings`. The first one settles which end he goes through them from:
 *  the one nearer to the way he came. */
function lookNext(
  world: World,
  hunter: Entity,
  trail: Readonly<GameTrailState>,
  headings: readonly HexHeading[],
): void {
  const last = headings.length - 1;
  const at = trail.bends % headings.length;
  const facingAt = (i: number): WalkDirection => walkOfHexHeading(headings[i] ?? HEX_HEADING.E);
  let back = trail.back;
  if (trail.bends === 0) {
    const came = world.tryGet(hunter, WalkFacing)?.direction ?? INITIAL_WALK_DIRECTION;
    back = walkTurnSteps(came, facingAt(last)) < walkTurnSteps(came, facingAt(0));
    if (back) world.add(hunter, GameTrail, { ...trail, back });
  }
  faceAlong(world, hunter, facingAt(back ? last - at : at));
}

/** Chance draws the next kind of sign, but the last one less often than an even draw would: in the long run he
 *  sets as many snares as he reads tracks, and a short run strays less from that. */
function nextSign({ world, ctx, entity }: PlannerContext, kinds: number): number {
  const last = world.tryGet(entity, GameBar)?.lastSign;
  if (last === undefined || kinds < 2) return ctx.rng.int(Math.max(1, kinds));
  if (ctx.rng.int(PERCENT) < SAME_SIGN_PCT) return last;
  return (last + 1 + ctx.rng.int(kinds - 1)) % kinds;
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
  // From one surveyed spot to the next, so that no string of short steps leads him past a far ford.
  const open = ground.spots().filter(serves);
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

/** The ring a hunter sets his signs in and the spots for them there. */
interface TrailRing extends Ring {
  readonly spots: () => readonly NodeId[];
}

/** Where he sets them: round the flag he was given, else out past the town where the last survey of
 *  `house` led; null before the first. */
function groundOf(plan: PlannerContext, house: Entity): TrailRing | null {
  const { world, ctx, terrain, entity } = plan;
  const flag = liveFlagOf(world, entity);
  if (flag !== undefined) {
    const center = entityNode(world, terrain, flag.flag);
    const far = flag.radius - GAME_LEASH_NODES;
    return { center, near: 0, far, spots: () => flagSpots(world, ctx, terrain, center, far) };
  }
  const center = interactionCellOf(world, ctx, terrain, house);
  const surveyed = world.tryGet(house, TrailGround);
  if (center === null || surveyed === undefined) return null;
  const { spots, reach } = surveyed;
  return { center, near: TRAIL_NEAREST_NODES, far: reach - GAME_LEASH_NODES, spots: () => spots };
}
