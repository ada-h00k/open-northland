import type { EquipClass, EquipRestorePct } from '@open-northland/data';
import { Equipment, Health } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { applyEquipWear, wearStepOf } from './wear.js';

// Carried draughts (mead, potions, carried food, provisions, the food and stamina amulets): one use
// applies what its good names, a restore or a drain relief, and spends one rated use, or nothing for an
// amulet. A draught acts on the spot, with no clip and no walk (original behavior), except one whose good
// `stopsToDrink`: its bearer stops and plays the eat clip (`lifecycle/needs/draughts.ts`). A company
// draught (beer) restores nothing: its sip holds the company bar where it stands for a while.

/** What a draught is taken for: a bar it restores on the spot, keyed like the content's `restorePct`; the
 *  drain relief its bearer stops for (`needDrainRelief`); a bar it restores on a stop; or the hold it
 *  puts on the company bar (`companyHoldSeconds`). */
type DraughtEffect = keyof EquipRestorePct | 'drainRelief' | 'companyHold' | StopRestore;
type StopRestore = 'stopHunger' | 'stopFatigue';
const STOP_RESTORE_BAR: Readonly<Record<StopRestore, 'hunger' | 'fatigue'>> = {
  stopHunger: 'hunger',
  stopFatigue: 'fatigue',
};

/** Owner's rule, departing from the original's sip-only-at-death save: a wound that would leave the
 *  bearer under this percent of its max hitpoints is softened by healing draughts. */
export const HEALING_DRAUGHT_BELOW_PCT = 50;

export interface CarriedDraught {
  readonly slot: number;
  readonly goodType: number;
  readonly equip: EquipClass;
}

/** Where a carried draught ranks: opened, permanent (an amulet), one that also restores a bar when taken
 *  for its drain relief, then rated uses. */
interface DraughtRank {
  readonly opened: boolean;
  readonly permanent: boolean;
  readonly richer: boolean;
  readonly uses: number;
}

function outranks(a: DraughtRank, b: DraughtRank): boolean {
  if (a.opened !== b.opened) return a.opened;
  if (a.permanent !== b.permanent) return a.permanent;
  if (a.richer !== b.richer) return a.richer;
  return a.uses < b.uses;
}

/**
 * The carried draught to take for `effect`, or null; `due`, when given, passes over a good it refuses. Original
 * behavior: an opened bottle goes before an amulet, an amulet before a full bottle, then the one with fewer
 * rated uses (small before large), then the lowest slot. Our rules: for a drain relief, a good that restores a
 * bar as well goes before one that does not (provisions before mead), and a good kept to soldiers serves a
 * soldier alone.
 */
export function draughtFor(
  world: World,
  ctx: SystemContext,
  e: Entity,
  effect: DraughtEffect,
  due?: (equip: EquipClass) => boolean,
): CarriedDraught | null {
  const eq = world.tryGet(e, Equipment);
  if (eq === undefined) return null;
  const goods = contentIndex(ctx.content).goods;
  let best: (CarriedDraught & DraughtRank) | null = null;
  let soldier: boolean | undefined;
  for (let slot = 0; slot < eq.misc.length; slot++) {
    const held = eq.misc[slot] ?? null;
    if (held === null || held.degreeOfUse >= ONE) continue;
    const equip = goods.get(held.goodType)?.equip;
    if (equip === undefined || !gives(equip, effect) || (due !== undefined && !due(equip))) continue;
    if (equip.soldierOnly === true) {
      soldier ??= isSoldier(world, ctx.content, e);
      if (!soldier) continue;
    }
    const rank: DraughtRank = {
      opened: held.degreeOfUse > ZERO,
      permanent: !equip.wears,
      richer: effect === 'drainRelief' && equip.restorePct !== undefined,
      uses: equip.uses ?? 0,
    };
    if (best === null || outranks(rank, best)) best = { slot, goodType: held.goodType, equip, ...rank };
  }
  return best === null ? null : { slot: best.slot, goodType: best.goodType, equip: best.equip };
}

function gives(equip: EquipClass, effect: DraughtEffect): boolean {
  if (effect === 'drainRelief') return equip.needDrainRelief !== undefined;
  if (effect === 'companyHold') return equip.companyHoldSeconds !== undefined;
  if (effect === 'stopHunger' || effect === 'stopFatigue') {
    return equip.stopsToDrink === true && equip.restorePct?.[STOP_RESTORE_BAR[effect]] !== undefined;
  }
  // What a draught its bearer stops for restores comes with its clip, never on the spot.
  return equip.stopsToDrink !== true && equip.restorePct?.[effect] !== undefined;
}

/** Spend one sip of the draught in misc `slot`; the last one empties the slot, and an amulet never wears. */
export function spendSip(world: World, ctx: SystemContext, e: Entity, slot: number): void {
  const held = world.get(e, Equipment).misc[slot];
  if (held == null) return;
  ctx.events.emit({ kind: 'draughtDrunk', entity: e, goodType: held.goodType });
  applyEquipWear(world, e, 'misc', slot, wearStepOf(ctx, held.goodType));
}

/**
 * Take `damage` off a bearer's hitpoints. While the wound would leave it under
 * {@link HEALING_DRAUGHT_BELOW_PCT} of its max, it drinks healing sips first, so a blow that would kill
 * is survived when the carried sips cover it. Hitpoints a temple raised above the max stay until the
 * damage takes them.
 */
export function woundBearer(world: World, ctx: SystemContext, e: Entity, damage: number): void {
  const health = world.get(e, Health);
  let hitpoints = health.hitpoints - damage;
  while (hitpoints * 100 < health.max * HEALING_DRAUGHT_BELOW_PCT) {
    const draught = draughtFor(world, ctx, e, 'healthMax');
    const sipPct = draught?.equip.restorePct?.healthMax;
    if (draught === null || sipPct === undefined) break;
    hitpoints += Math.trunc((health.max * sipPct) / 100);
    spendSip(world, ctx, e, draught.slot);
  }
  world.mut(e, Health).hitpoints = Math.max(0, Math.min(Math.max(health.max, health.hitpoints), hitpoints));
}
