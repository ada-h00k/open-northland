import { PRAYER_SITE } from '@open-northland/data';
import {
  AtomicClock,
  CurrentAtomic,
  DefenceMode,
  DeferredOrder,
  JobAssignment,
  ownerOf,
} from '../../../components/index.js';
import type { AtomicEffect } from '../../../core/atomic-effect.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { BLESSING_BEAT_TICKS, hasMoreToBless, shareBlessing } from '../../lifecycle/temple/index.js';
import { isFinishedPrayerSite } from '../../readviews/index.js';
import { heldOffEconomy } from '../action-owner.js';
import { calledFromKnees } from './prayer.js';

type Blessing = Extract<AtomicEffect, { kind: 'bless' }>;

/** The share a blessing of `duration` ticks gives a beat before its last, while the priest is still down: his
 *  clip rises in its last ticks. */
function lastShareKnelt(duration: number): number {
  return (Math.floor(duration / BLESSING_BEAT_TICKS) - 1) * BLESSING_BEAT_TICKS;
}

/** The share `priest` gives `elapsed` ticks into his blessing, and before he would rise whether he stays down. */
export function advanceBlessing(
  world: World,
  ctx: SystemContext,
  priest: Entity,
  blessing: Blessing,
  elapsed: number,
  duration: number,
): void {
  if (elapsed % BLESSING_BEAT_TICKS !== 0) return;
  shareBlessing(world, ctx, priest, elapsed === BLESSING_BEAT_TICKS);
  if (elapsed !== lastShareKnelt(duration)) return;
  const kneelsOn = continuesBlessing(world, ctx, priest, blessing.temple);
  if (kneelsOn !== (blessing.kneelsOn === true))
    world.mut(priest, CurrentAtomic).effect = { ...blessing, kneelsOn };
}

/**
 * Start the clip of `priest` over when he stays down, and tell whether he does. An order that came after he
 * settled on that plays the clip's end first, so he rises before he goes.
 */
export function staysKneeling(world: World, ctx: SystemContext, priest: Entity): boolean {
  const { effect, duration } = world.get(priest, CurrentAtomic);
  if (effect.kind !== 'bless' || effect.kneelsOn !== true) return false;
  const called = world.has(priest, DeferredOrder);
  if (called) world.mut(priest, CurrentAtomic).effect = { ...effect, kneelsOn: false };
  world.add(priest, AtomicClock, { startedAt: ctx.tick - (called ? lastShareKnelt(duration) : 0) });
  return true;
}

/** Deliberate rule: a priest stays on his knees while a soldier in his circle wants healing (owner ruling),
 *  unless something the planner puts before his work calls him, or his temple or his oil is gone. */
function continuesBlessing(world: World, ctx: SystemContext, priest: Entity, temple: Entity): boolean {
  return (
    world.tryGet(priest, JobAssignment)?.workplace === temple &&
    world.isAlive(temple) &&
    isFinishedPrayerSite(world, ctx, temple, PRAYER_SITE.temple) &&
    !heldOffEconomy(world, priest) &&
    !calledFromKnees(world, ctx, priest) &&
    !seatOnAlarm(world, priest) &&
    hasMoreToBless(world, ctx, priest)
  );
}

/** Whether a building of `e`'s owner is on alarm, which may call it in. */
function seatOnAlarm(world: World, e: Entity): boolean {
  const owner = ownerOf(world, e);
  for (const house of world.query(DefenceMode)) if (ownerOf(world, house) === owner) return true;
  return false;
}
