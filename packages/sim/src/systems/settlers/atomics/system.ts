import {
  AtomicClock,
  atomicElapsed,
  CoinDrillOrder,
  CurrentAtomic,
  DeferredOrder,
  endIdleStreak,
  Fleeing,
  HarvestFocus,
  needsEnabled,
  ownerOf,
  Resting,
  removeCurrentAtomic,
  Unloaded,
} from '../../../components/index.js';
import type { AtomicEffect } from '../../../core/atomic-effect.js';
import type { Entity, World } from '../../../ecs/world.js';
import { POSTED_SWING_SHARE_PCT, standsAtPost } from '../../conflict/posts/tower-post.js';
import { isLiveMark } from '../../conflict/shots/shot-aim.js';
import type { System, SystemContext } from '../../context.js';
import { collectShelters, shelterHasRoom } from '../../defence/index.js';
import { religionAllowsClip } from '../../lifecycle/needs/religion.js';
import { WHOLE_CLIP } from '../../progression/index.js';
import { atomicClip, clipClockAt, eventTick, eventTickWithin } from '../../readviews/animations.js';
import { trySettlerIdentity } from '../../readviews/index.js';
import { prayerSiteAvailable } from '../../readviews/prayer-sites.js';
import { advanceBlessing, staysKneeling } from './blessing.js';
import { applyEffect } from './effects/apply.js';
import {
  applyPendingHitReactions,
  lungeForward,
  type PendingHitReaction,
  resolveAttackHit,
} from './effects/combat/index.js';
import { advanceFishingAtomic } from './effects/goods/fishing.js';
import { continuesHarvest } from './effects/goods/index.js';
import { applyClipNeedEvents } from './effects/need-events.js';
import { applyAtomicStockEvents } from './effects/stock-events.js';
import { calledAway, continuesPrayer } from './prayer.js';
import { atomicSchedule, NO_ATOMIC } from './schedule.js';
import { emitAtomicSoundCues } from './sound-cue.js';
import {
  armStrokeFollowThrough,
  armStrokeRest,
  holdHarvestStance,
  rememberHarvestNode,
  strokeTakeUp,
} from './stroke-cadence.js';

/**
 * Advance the running `CurrentAtomic`s and apply each one's effect on completion. Only the atomics with
 * something to do this tick are visited ({@link atomicSchedule}), in the store's insertion order.
 */
export const atomicSystem: System = (world, ctx) => {
  // A blow's reaction is collected so the pass never starts or ends another settler's atomic mid-walk;
  // self-removal on completion stays the only membership change.
  const pendingReactions: PendingHitReaction[] = [];
  // A rule only a command changes, so it holds for the whole pass.
  const needsOn = needsEnabled(world);
  const schedule = atomicSchedule(world);
  schedule.begin(ctx.tick, ctx.content);
  for (let e = schedule.next(); e !== NO_ATOMIC; e = schedule.next()) {
    advanceAtomic(world, ctx, e, needsOn, pendingReactions);
    schedule.settle(e);
  }
  applyPendingHitReactions(world, ctx, pendingReactions);
};

/** Run one tick of `e`'s atomic: its checks, the events its clip authors on this tick, and its end. */
function advanceAtomic(
  world: World,
  ctx: SystemContext,
  e: Entity,
  needsOn: boolean,
  pendingReactions: PendingHitReaction[],
): void {
  let clock = world.get(e, AtomicClock);
  if ('pendingElapsed' in clock) {
    clock = { startedAt: ctx.tick - 1 - clock.pendingElapsed };
    world.add(e, AtomicClock, clock);
    endIdleStreak(world, e);
  }
  const elapsed = atomicElapsed(clock, ctx.tick);
  const running = world.get(e, CurrentAtomic);
  if (
    running.effect.kind === 'pray' &&
    running.targetEntity !== null &&
    !prayerSiteAvailable(world, ctx, e, running.targetEntity as Entity)
  ) {
    removeCurrentAtomic(world, e);
    return;
  }
  const duration = Math.max(1, running.duration);
  // The clip ticks this tick plays: `played` alone at the clip's own pace, none or several otherwise.
  const played = clipClockAt(running, elapsed);
  const before = clipClockAt(running, elapsed - 1);
  const clipSpan = running.clipTicks ?? duration;
  const workshopDisplay =
    running.effect.kind === 'produce' && world.tryGet(e, Resting)?.at === running.targetEntity;
  let settler = trySettlerIdentity(world, ctx.content, e);
  let clip = settler === undefined ? undefined : atomicClip(ctx.content, settler, running.atomicId);
  if (
    needsOn &&
    !workshopDisplay &&
    settler !== undefined &&
    !religionAllowsClip(world, ctx, e, settler, clip, before)
  ) {
    removeCurrentAtomic(world, e);
    return;
  }

  if (running.effect.kind === 'attack' && losesThrow(world, running.effect, before, clipSpan)) {
    removeCurrentAtomic(world, e);
    return;
  }

  // Each authored attack event lands at its frame. Only a swing with no bound clip uses the
  // completion fallback; a bound clip with no attack event is a visual feint.
  if (running.effect.kind === 'attack') {
    const frames = running.effect.hitFrames;
    let struck = false;
    if (frames === undefined) {
      struck = elapsed === duration;
      if (struck) resolveAttackHit(world, ctx, e, running, running.effect, pendingReactions, WHOLE_CLIP);
    } else {
      // Indexed, with no closure: every swing in flight asks this every tick.
      for (let i = 0; i < frames.length; i++) {
        const at = eventTickWithin(frames[i] as number, clipSpan);
        if (at <= before || at > played) continue;
        struck = true;
        const share = { event: i, events: frames.length };
        resolveAttackHit(world, ctx, e, running, running.effect, pendingReactions, share);
      }
    }
    const lunge = running.effect.lunge;
    if (lunge !== undefined) {
      for (let i = lungesWithin(lunge.frames, before, played); i > 0; i--)
        lungeForward(world, ctx, e, lunge.direction);
    }
    // A blow may have rewritten the striker's identity, so its clip is joined again after one.
    if (struck) {
      settler = trySettlerIdentity(world, ctx.content, e);
      clip = settler === undefined ? undefined : atomicClip(ctx.content, settler, running.atomicId);
    }
  }

  // A coin drill's clip runs only for the order that paid for it; its coin and points are the term's.
  if (
    running.effect.kind === 'coinDrill' &&
    world.tryGet(e, CoinDrillOrder)?.house !== running.effect.house
  ) {
    removeCurrentAtomic(world, e);
    return;
  }
  // A drink borrows the eat clip, and the draught pays instead of the clip's food events. A merchant's work inside
  // borrows the talk clip and is no company.
  const borrowsClip = running.effect.kind === 'drink' || running.effect.kind === 'marketDeal';
  if (needsOn && !workshopDisplay && !borrowsClip && settler !== undefined) {
    const meal = running.effect.kind === 'eat';
    const posted = running.effect.kind === 'attack' && standsAtPost(world, e) !== null;
    const sharePct = posted ? POSTED_SWING_SHARE_PCT : undefined;
    for (let at = before + 1; at <= played; at++)
      applyClipNeedEvents(world, ctx, e, settler, clip, at, meal, true, sharePct);
  }
  // Tested here: only a slaughter clip deposits, and the pass is too large for the call to inline.
  if (running.effect.kind === 'slay') {
    for (let at = before + 1; at <= played; at++) applyAtomicStockEvents(world, ctx, e, running, at);
  }
  emitAtomicSoundCues(world, ctx, e, running, before, played, clip);

  if (elapsed < duration) {
    if (running.effect.kind === 'bless') advanceBlessing(world, ctx, e, running.effect, elapsed, duration);
    return;
  }
  const completedAtomicId = running.atomicId;
  // A prayer that goes on restarts its clock alone: its record stays as it is, so it is not acquired.
  if (running.effect.kind === 'pray' && continuesPrayer(world, ctx, e, completedAtomicId)) {
    world.add(e, AtomicClock, { startedAt: ctx.tick });
    ctx.events.emit({ kind: 'atomicCompleted', entity: e, atomicId: completedAtomicId });
    return;
  }
  const atomic = world.mut(e, CurrentAtomic);
  if (atomic.effect.kind === 'fish') {
    const continues = advanceFishingAtomic(world, ctx, e, atomic, atomic.effect);
    ctx.events.emit({ kind: 'atomicCompleted', entity: e, atomicId: completedAtomicId });
    if (continues) return;
    removeCurrentAtomic(world, e);
    return;
  }
  const extracted = applyEffect(world, ctx, e, atomic);
  ctx.events.emit({ kind: 'atomicCompleted', entity: e, atomicId: completedAtomicId });
  if (atomic.effect.kind === 'bless' && staysKneeling(world, ctx, e)) return;
  // A pickup lifts a unit a bend and plays its clip again for the units left.
  if (atomic.effect.kind === 'pickup' && extracted !== undefined && extracted > 0) {
    atomic.effect = { ...atomic.effect, amount: extracted };
    world.add(e, AtomicClock, { startedAt: ctx.tick });
    return;
  }
  // A stroke that leaves its node part-worked takes it up again per `strokeTakeUp`: a follow-through
  // re-arms in place so this iteration stays safe, the other two hand the settler back to the planner,
  // as does the stroke that extracts. "Non-interruptible" protects the clip in flight, not the whole job,
  // so a parked order releases the settler at either boundary.
  const parked = world.has(e, DeferredOrder);
  if (atomic.effect.kind === 'track' && (extracted ?? 0) > 0 && worksSignOn(world, ctx, e)) {
    world.add(e, AtomicClock, { startedAt: ctx.tick });
    return;
  }
  if (atomic.effect.kind === 'harvest') {
    const node = atomic.effect.resource;
    const takeUp =
      (extracted ?? 0) === 0 && continuesHarvest(world, node)
        ? strokeTakeUp(world, ctx, e, node, atomic.atomicId)
        : 'fresh';
    if (takeUp === 'followThrough') {
      rememberHarvestNode(world, e, node);
      if (!parked) {
        armStrokeFollowThrough(atomic, node);
        world.add(e, AtomicClock, { startedAt: ctx.tick });
        return;
      }
    } else if (takeUp === 'inPlace') {
      holdHarvestStance(world, ctx, e, node);
    } else if (world.has(e, HarvestFocus)) {
      world.remove(e, HarvestFocus);
    }
  } else if (atomic.effect.kind === 'harvestFollowThrough' && !parked) {
    armStrokeRest(world, ctx, e, atomic);
    world.add(e, AtomicClock, { startedAt: ctx.tick });
    return;
  }
  if (atomic.effect.kind === 'attack' && atomic.effect.projectile?.reloads === true)
    world.remove(e, Unloaded);
  removeCurrentAtomic(world, e);
}

/** Whether `hunter` goes straight on to the next clip of his sign, since a tick of standing between two would flash
 *  the idle pose. An order, a pressing need, a blow or an alarm with a place for him ends the sign for now. */
function worksSignOn(world: World, ctx: SystemContext, hunter: Entity): boolean {
  return (
    !world.has(hunter, Fleeing) &&
    !calledAway(world, ctx, hunter) &&
    !shelterHasRoom(collectShelters(world, ctx), ownerOf(world, hunter))
  );
}

/** Whether attack `effect`, `played` ticks into its clip of `clipSpan`, is a throw whose target is gone while
 *  the good is still in the hand. Our rule: the thrower lowers his arm and keeps it, where playing on would
 *  show it leave the hand and fly nowhere. */
function losesThrow(
  world: World,
  effect: Extract<AtomicEffect, { kind: 'attack' }>,
  played: number,
  clipSpan: number,
): boolean {
  if (effect.thrown === undefined) return false;
  const release = effect.hitFrames?.[0];
  const loosed = release === undefined ? clipSpan : eventTickWithin(release, clipSpan);
  return played < loosed && !isLiveMark(world, effect.target);
}

/** How many of a lunge's `frames` fire on the clip ticks past `before` through `played`. */
function lungesWithin(frames: readonly number[], before: number, played: number): number {
  let count = 0;
  for (let i = 0; i < frames.length; i++) {
    const at = eventTick(frames[i] as number);
    if (at > before && at <= played) count++;
  }
  return count;
}
