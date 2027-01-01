import {
  Health,
  type LingeringWound,
  WOUND_STEP_PER_MILLE,
  WOUND_STRENGTH_STEPS,
} from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Component, Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { woundBearer } from '../equipment/index.js';
import { isUnharmable } from './invulnerable.js';
import { creditKill } from './kill.js';

const PER_MILLE = 1000;
const PERCENT = 100;

/** The lingering wound `victim` bears once `hitpoints` more join the `pending` ones, the whole to be taken
 *  over `seconds`, on the account of `by` and his side. */
export function deepenedWound(
  world: World,
  victim: Entity,
  pending: number,
  hitpoints: number,
  seconds: number,
  by: Entity | null,
  player: number | null,
): LingeringWound {
  const whole = pending + hitpoints;
  const perSecond = Math.ceil(whole / seconds);
  const step = Math.max(1, Math.floor((world.get(victim, Health).max * WOUND_STEP_PER_MILLE) / PER_MILLE));
  return {
    pending: whole,
    perSecond,
    strength: Math.min(WOUND_STRENGTH_STEPS, Math.ceil(perSecond / step)),
    by,
    player,
  };
}

/** What `pct` percent of a blow that took `dealt` hitpoints leaves behind: at least one of a wounding blow. */
export function lingeringShare(dealt: number, pct: number): number {
  return dealt <= 0 ? 0 : Math.max(1, Math.floor((dealt * pct) / PERCENT));
}

/**
 * Take a second's share of `wound` off every body that bears it on the beat, and drop it once it is used up.
 * Armor does not count against it; a healing draught answers it as it answers any wound. A death is the kill
 * of whoever dealt it. Work scales with the bodies that bear it.
 */
export function drainLingeringWounds<W extends LingeringWound>(
  world: World,
  ctx: SystemContext,
  wound: Component<W>,
): void {
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const e of world.canonicalQuery(wound)) {
    const held = world.get(e, wound);
    const hitpoints = world.tryGet(e, Health)?.hitpoints ?? 0;
    if (hitpoints <= 0) continue;
    const taken = Math.min(held.perSecond, held.pending);
    if (!isUnharmable(world, ctx.content, e)) {
      // Divine Care takes the wound out with the death it wards off.
      if (woundBearer(world, ctx, e, taken, 'combat')) continue;
      if (world.get(e, Health).hitpoints <= 0) {
        creditKill(world, ctx, held.by, held.player ?? undefined, e);
        continue;
      }
    }
    if (taken >= held.pending) world.remove(e, wound);
    else world.mut(e, wound).pending = held.pending - taken;
  }
}
