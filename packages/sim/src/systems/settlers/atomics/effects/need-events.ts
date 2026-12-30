import type { AtomicAnimation } from '@open-northland/data';
import {
  needsEnabled,
  ownerOf,
  recordEnergyAid,
  recordHunger,
  recordMealEnergy,
  type SettlerIdentity,
  SettlerNeeds,
} from '../../../../components/index.js';
import type { AtomicEffect } from '../../../../core/atomic-effect.js';
import { fx } from '../../../../core/fixed.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { holdsBodyNeeds } from '../../../equipment/index.js';
import {
  applyNeedUnits,
  drainReliefPctAt,
  mutNeeds,
  needBar,
  settlerCarriesNeeds,
} from '../../../lifecycle/needs/index.js';
import { atomicClip, clipEventFactsOf, clipFrameAt } from '../../../readviews/animations.js';
import { ATOMIC_EVENT_CHANNEL, jobIgnoresHomeHouse, trySettlerIdentity } from '../../../readviews/index.js';
import { isAtOwnHome } from '../../indoors.js';

// The need half of an atomic: the extracted `atomicanimations.ini` `event <at> <channel> <delta>` tuples,
// applied at the frame each names. Work drains, meals, rest and prayer all reach a settler's bars through
// here, so a clip's own data decides what an action is worth and an interrupted clip keeps the pulses it
// already played.

const PERCENT = 100;

/** How much more food served at home counts. */
export const AT_HOME_FACTOR = 2;
/** How much of the rest taken away from home counts, for a trade that goes home at all. */
export const AWAY_REST_DIVISOR = 2;

/**
 * Apply the need events the clip `e` is playing carries at its current frame, for a settler whose bars move
 * at all ({@link settlerCarriesNeeds}). Original behavior for what an event gives:
 * - rest counts in full at home ({@link isAtOwnHome}) and half away from it, unless the trade is one
 *   `jobtypes.ini` marks `ignoresHomeHouseFlag`;
 * - food counts double at home;
 * - company and piety count as authored.
 *
 * Our rules: what an event takes off rest and food counts as authored wherever the settler stands, where
 * the original scales it as it scales a gift; a carried good that holds hunger and fatigue still voids it;
 * otherwise, while a drain relief covers the tick (a sip of mead), it is cut by its percent, truncated.
 */
export function applyAtomicNeedEvents(
  world: World,
  ctx: SystemContext,
  e: Entity,
  atomic: { readonly atomicId: number; readonly effect: AtomicEffect },
  clipTick: number,
  repeatClip = true,
): void {
  if (!needsEnabled(world)) return;
  const settler = trySettlerIdentity(world, ctx.content, e);
  if (settler === undefined) return;
  applyClipNeedEvents(
    world,
    ctx,
    e,
    settler,
    atomicClip(ctx.content, settler, atomic.atomicId),
    clipTick,
    atomic.effect.kind === 'eat',
    repeatClip,
  );
}

/** {@link applyAtomicNeedEvents} for a pass that has checked needs are on and resolved the settler's clip;
 *  `meal` for one that eats a unit of food, `sharePct` the percent of each event that counts. */
export function applyClipNeedEvents(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  animation: AtomicAnimation | undefined,
  clipTick: number,
  meal: boolean,
  repeatClip = true,
  sharePct = PERCENT,
): void {
  if (animation === undefined) return;
  // A workshop batch never wraps: a replacement maker may bind a shorter clip.
  const frame = repeatClip ? clipFrameAt(clipTick, animation.length) : clipTick - 1;
  if (!clipEventFactsOf(animation).needFrames.has(frame)) return;
  if (!settlerCarriesNeeds(world, ctx.content, e, settler)) return;

  let rest = 0;
  let food = 0;
  let company = 0;
  let piety = 0;
  let atHome: boolean | undefined;
  /** Food units a running relief takes off what the events cost. */
  let eased = 0;
  for (let i = 0; i < animation.events.length; i++) {
    const event = animation.events[i];
    if (event === undefined) continue;
    if (event.at !== frame) continue;
    const delta = Math.trunc(((event.value ?? 0) * sharePct) / PERCENT);
    if (delta === 0) continue;
    if (event.type === ATOMIC_EVENT_CHANNEL.REST) {
      if (delta < 0) {
        rest += delta;
        continue;
      }
      atHome ??= isAtOwnHome(world, ctx, e);
      rest +=
        atHome || jobIgnoresHomeHouse(ctx.content, settler.jobType)
          ? delta
          : Math.trunc(delta / AWAY_REST_DIVISOR);
    } else if (event.type === ATOMIC_EVENT_CHANNEL.HUNGER) {
      if (delta < 0) {
        food += delta;
        continue;
      }
      atHome ??= isAtOwnHome(world, ctx, e);
      food += atHome ? delta * AT_HOME_FACTOR : delta;
    } else if (event.type === ATOMIC_EVENT_CHANNEL.LEISURE) company += delta;
    else if (event.type === ATOMIC_EVENT_CHANNEL.PIETY) piety += delta;
  }
  if (rest === 0 && food === 0 && company === 0 && piety === 0) return;

  if (rest < 0 || food < 0) {
    if (holdsBodyNeeds(world, ctx.content, e)) {
      rest = Math.max(rest, 0);
      food = Math.max(food, 0);
      if (rest === 0 && food === 0 && company === 0 && piety === 0) return;
    } else {
      const relief = drainReliefPctAt(world.get(e, SettlerNeeds), ctx.tick);
      if (relief > 0) {
        if (rest < 0) rest = Math.trunc((rest * (PERCENT - relief)) / PERCENT);
        if (food < 0) {
          const full = food;
          food = Math.trunc((food * (PERCENT - relief)) / PERCENT);
          eased = food - full;
        }
      }
    }
  }
  const s = mutNeeds(world, e, ctx.tick);
  if (rest !== 0) s.fatigue = applyNeedUnits(s.fatigue, rest);
  if (food !== 0) {
    const before = s.hunger;
    s.hunger = applyNeedUnits(before, food);
    const owner = ownerOf(world, e);
    if (food < 0) recordHunger(world, owner, s.drain, 'deeds', fx.sub(s.hunger, before));
    else if (meal) recordMealEnergy(world, owner, fx.sub(before, s.hunger));
    if (eased > 0 && s.reliefGood !== undefined) {
      recordEnergyAid(world, owner, s.reliefGood, 0, needBar(eased));
    }
  }
  if (company !== 0) s.enjoyment = applyNeedUnits(s.enjoyment, company);
  if (piety !== 0) s.piety = applyNeedUnits(s.piety, piety);
}
