import {
  clearNeedOrder,
  Marriage,
  needsEnabled,
  Residence,
  type SettlerIdentity,
  SettlerNeeds,
} from '../../../components/index.js';
import type { AtomicEffect } from '../../../core/atomic-effect.js';
import { ZERO } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { homeQualityActive } from '../../family/home-quality.js';
import { homeUsedBy } from '../../family/households.js';
import { wearLodging } from '../../family/lodging.js';
import { carriesNeeds, mutNeeds, NEED_SATED_THRESHOLD, needLevel } from '../../lifecycle/needs/index.js';
import { atomicClipName, atomicDuration, atomicEventChannelDelta } from '../../readviews/animations.js';
import { ATOMIC_EVENT_CHANNEL, trySettlerIdentity } from '../../readviews/index.js';
import type { SupplyTally } from '../../stores/index.js';
import { mealAtomicId, SLEEP_ATOMIC_ID, startAtomic, startMeal } from '../atomics/start.js';
import { heldIndoors, isInside } from '../indoors.js';
import { storedFoodGood } from '../targets/index.js';

const { REST, HUNGER } = ATOMIC_EVENT_CHANNEL;

// The at-home top-up: a settler that came home for one need serves the rest before going back out, so it
// leaves rested and fed rather than making a second trip for each bar. Approximation: the chain and its
// NEED_SATED target are authored. It plays the same clips as anywhere else; being at home only scales what
// they pay (`applyAtomicNeedEvents`).

/** One round of the at-home chain in `home`: the atomic to run, what it does, and what it faces. */
interface HomeRound {
  readonly home: Entity;
  readonly atomicId: number;
  readonly effect: Extract<AtomicEffect, { kind: 'sleep' | 'eat' }>;
  readonly target: Entity;
}

/**
 * The round the at-home chain serves `e` next, rest first, then a meal off the family larder. Null when `e`
 * is not indoors in a home it uses, when another system holds it there and when no bar is left it can top
 * up. A round whose clip moves no bar is skipped, or the chain would hold the settler in its house for good.
 */
function nextHomeRound(world: World, ctx: SystemContext, supply: SupplyTally, e: Entity): HomeRound | null {
  if (!needsEnabled(world) || !carriesNeeds(world, ctx.content, e)) return null;
  if (heldIndoors(world, e)) return null;
  const settler = trySettlerIdentity(world, ctx.content, e);
  if (settler === undefined) return null;
  const home = homeUsedBy(world, ctx, e);
  if (home === undefined || !isInside(world, e, home)) return null;
  const needs = world.get(e, SettlerNeeds);
  if (
    needLevel(needs, 'fatigue', ctx.tick) > NEED_SATED_THRESHOLD &&
    homeClipServes(ctx, settler, SLEEP_ATOMIC_ID, REST)
  ) {
    return { home, atomicId: SLEEP_ATOMIC_ID, effect: { kind: 'sleep' }, target: e };
  }
  if (needLevel(needs, 'hunger', ctx.tick) > NEED_SATED_THRESHOLD) {
    const goodType = storedFoodGood(world, ctx, home, supply);
    if (goodType !== null) {
      const atomicId = mealAtomicId(ctx.content, settler, goodType);
      if (homeClipServes(ctx, settler, atomicId, HUNGER))
        return { home, atomicId, effect: { kind: 'eat', goodType, from: home }, target: home };
    }
  }
  return null;
}

/** Whether the clip this settler plays for `atomicId` pays anything into `channel`. */
function homeClipServes(
  ctx: SystemContext,
  settler: SettlerIdentity,
  atomicId: number,
  channel: number,
): boolean {
  const clip = atomicClipName(ctx.content, settler, atomicId);
  return clip !== undefined && atomicEventChannelDelta(ctx.content, clip, channel) > 0;
}

/** Whether `e` has an at-home round left to serve. The planner keeps such a settler inside instead of
 *  stepping it back out between rounds. */
export function topsUpAtHome(world: World, ctx: SystemContext, supply: SupplyTally, e: Entity): boolean {
  return nextHomeRound(world, ctx, supply, e) !== null;
}

/**
 * What stepping into its own home gives `e`, on every entry. Owner's rule: a married settler leaves its
 * company bar full, wherever its spouse is; filling it outright is the approximation, as no clip in the data
 * pays company at home. Our rule: a burning holy fire fills Religion and answers a prayer order, with no
 * clip and no oil spent.
 */
export function serveOnComingHome(world: World, ctx: SystemContext, e: Entity): void {
  if (!needsEnabled(world) || !carriesNeeds(world, ctx.content, e)) return;
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined) return;
  if (world.has(e, Marriage) && needLevel(needs, 'enjoyment', ctx.tick) !== ZERO)
    mutNeeds(world, e, ctx.tick).enjoyment = ZERO;
  const home = world.tryGet(e, Residence)?.home;
  if (home === undefined || !isInside(world, e, home) || !homeQualityActive(world, ctx, home, 'piety'))
    return;
  if (world.get(e, SettlerNeeds).piety > ZERO) world.mut(e, SettlerNeeds).piety = ZERO;
  clearNeedOrder(world, e, 'piety');
}

/** Serve one round of the at-home chain. */
export function planHomeTopUp(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  supply: SupplyTally,
): boolean {
  const round = nextHomeRound(world, ctx, supply, e);
  if (round === null) return false;
  if (round.effect.kind === 'eat') {
    if (!startMeal(world, ctx, e, settler, round.effect)) return false;
  } else {
    const duration = atomicDuration(ctx.content, settler, round.atomicId);
    startAtomic(world, e, round.atomicId, round.effect, duration, round.target);
  }
  wearLodging(world, ctx, round.home, e, round.effect.kind === 'sleep' ? 'sleep' : 'meal');
  return true;
}
