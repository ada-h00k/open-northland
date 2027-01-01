import type { EquipClass, EquipRestorePct } from '@open-northland/data';
import {
  Ablaze,
  DivineCare,
  Equipment,
  Health,
  healedOf,
  Mending,
  Poison,
  unitsAt,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { packBag } from './bundle.js';
import { wearCarried } from './wear.js';

// Carried draughts (mead, potions, carried food, the food and stamina amulets), loose or in a bundle: one
// use applies what its good names, a restore or a drain relief, and spends one rated use, or nothing for an
// amulet. A draught acts on the spot, with no clip and no walk (original behavior), except one whose good
// `stopsToDrink`: its bearer stops and plays the eat clip (`lifecycle/needs/draughts.ts`). A company
// draught (beer) restores nothing: its sip holds the company bar where it stands for a while. Spices are
// used with a meal, a pinch adding to what it restores.

/** What a draught is taken for: a bar it restores on the spot, keyed like the content's `restorePct`; the
 *  drain relief its bearer stops for (`needDrainRelief`); the meal it is, eaten on a stop
 *  ({@link isCarriedMeal}); the hold it puts on the company bar (`companyHoldSeconds`); or what it adds to a
 *  meal (`mealBonusPct`). */
type DraughtEffect = keyof EquipRestorePct | 'drainRelief' | 'companyHold' | 'mealBonus' | 'meal';

/** Whether a carried good is a meal its bearer stops to eat (carried food). */
export function isCarriedMeal(equip: EquipClass): boolean {
  return equip.stopsToDrink === true && equip.restorePct?.hunger !== undefined;
}

/** Owner's rule, departing from the original's sip-only-at-death save: a wound that would leave the
 *  bearer under this percent of its max hitpoints is softened by healing draughts. */
export const HEALING_DRAUGHT_BELOW_PCT = 50;
/** Our rule, the owner's level: a bearer starts a carried balm once a wound leaves it under this percent
 *  of its max hitpoints, early because one blow is usually followed by more. */
export const MENDING_BELOW_PCT = 80;
/** Our rule: a bearer with a balm at work, or one to start, leaves its healing draughts until a wound
 *  would leave it under this percent, so the cheap balm is spent before the potion. */
export const HEALING_DRAUGHT_MENDING_BELOW_PCT = 25;

/** A unit to take, by its place, a bundle's own for one in it, and its good. */
export interface CarriedDraught {
  readonly slot: number;
  readonly goodType: number;
  readonly equip: EquipClass;
}

/** Where a carried draught ranks: opened, permanent (an amulet), then rated uses. */
interface DraughtRank {
  readonly opened: boolean;
  readonly permanent: boolean;
  readonly uses: number;
}

function outranks(a: DraughtRank, b: DraughtRank): boolean {
  if (a.opened !== b.opened) return a.opened;
  if (a.permanent !== b.permanent) return a.permanent;
  return a.uses < b.uses;
}

/**
 * The carried draught to take for `effect`, or null. Original behavior: an opened bottle goes before an
 * amulet, an amulet before a full bottle, then the one with fewer rated uses (small before large), then the
 * lowest slot. Our rule: a good kept to soldiers serves a soldier alone.
 */
export function draughtFor(
  world: World,
  ctx: SystemContext,
  e: Entity,
  effect: DraughtEffect,
): CarriedDraught | null {
  const eq = world.tryGet(e, Equipment);
  if (eq === undefined) return null;
  const goods = contentIndex(ctx.content).goods;
  let best: (CarriedDraught & DraughtRank) | null = null;
  let soldier: boolean | undefined;
  for (let slot = 0; slot < eq.misc.length; slot++) {
    const held = eq.misc[slot];
    if (held == null) continue;
    for (const { goodType, degreeOfUse } of unitsAt(held)) {
      if (degreeOfUse >= ONE) continue;
      const equip = goods.get(goodType)?.equip;
      if (equip === undefined || !gives(equip, effect)) continue;
      if (equip.soldierOnly === true) {
        soldier ??= isSoldier(world, ctx.content, e);
        if (!soldier) continue;
      }
      const rank: DraughtRank = {
        opened: degreeOfUse > ZERO,
        permanent: !equip.wears,
        uses: equip.uses ?? 0,
      };
      if (best === null || outranks(rank, best)) best = { slot, goodType, equip, ...rank };
    }
  }
  return best === null ? null : { slot: best.slot, goodType: best.goodType, equip: best.equip };
}

function gives(equip: EquipClass, effect: DraughtEffect): boolean {
  if (effect === 'drainRelief') return equip.needDrainRelief !== undefined;
  if (effect === 'companyHold') return equip.companyHoldSeconds !== undefined;
  if (effect === 'mealBonus') return equip.mealBonusPct !== undefined;
  if (effect === 'meal') return isCarriedMeal(equip);
  // What a draught its bearer stops for restores comes with its clip, never on the spot.
  return equip.stopsToDrink !== true && equip.restorePct?.[effect] !== undefined;
}

/** Spend one sip of `draught`; the last one uses the unit up and makes room a loose unit may be packed into,
 *  and an amulet never wears. */
export function spendSip(
  world: World,
  ctx: SystemContext,
  e: Entity,
  { slot, goodType }: Pick<CarriedDraught, 'slot' | 'goodType'>,
): void {
  ctx.events.emit({ kind: 'draughtDrunk', entity: e, goodType });
  wearCarried(world, ctx, e, slot, goodType);
  packBag(world, ctx, e);
}

/**
 * Take `damage` off a bearer's hitpoints. While the wound would leave it under
 * {@link HEALING_DRAUGHT_BELOW_PCT} of its max, it drinks healing sips first, so a blow that would kill
 * is survived when the carried sips cover it; poison in the body takes its share of every sip. A survivor
 * left under {@link MENDING_BELOW_PCT} starts a carried balm. Divine Care saves from a `combat` wound
 * alone, after the sips: hunger and a map's script still kill. Hitpoints a temple raised above the max stay
 * until the damage takes them.
 * Returns whether Divine Care saved the bearer.
 */
export function woundBearer(
  world: World,
  ctx: SystemContext,
  e: Entity,
  damage: number,
  cause: 'combat' | 'other' = 'other',
): boolean {
  const health = world.get(e, Health);
  let hitpoints = health.hitpoints - damage;
  const mends = world.has(e, Mending) || balmSlotOf(world, ctx, e) !== null;
  const sipBelowPct = mends ? HEALING_DRAUGHT_MENDING_BELOW_PCT : HEALING_DRAUGHT_BELOW_PCT;
  while (hitpoints * 100 < health.max * sipBelowPct) {
    const draught = draughtFor(world, ctx, e, 'healthMax');
    const sipPct = draught?.equip.restorePct?.healthMax;
    if (draught === null || sipPct === undefined) break;
    hitpoints += healedOf(world, e, Math.trunc((health.max * sipPct) / 100));
    spendSip(world, ctx, e, draught);
  }
  const left = hitpoints <= 0 && cause === 'combat' ? hitpointsSaved(world, ctx, e, health.max) : 0;
  if (left > 0) hitpoints = left;
  world.mut(e, Health).hitpoints = Math.max(0, Math.min(Math.max(health.max, health.hitpoints), hitpoints));
  startMending(world, ctx, e);
  return left > 0;
}

/** What Divine Care leaves `e` of a blow that would kill it, spending the care; none without it. It clears the
 *  poison in the body and the fire on it too, which would finish him with no further blow. */
function hitpointsSaved(world: World, ctx: SystemContext, e: Entity, max: number): number {
  const care = world.tryGet(e, DivineCare);
  if (care === undefined || care.until <= ctx.tick) return 0;
  const left = Math.max(1, Math.trunc((max * care.leftPct) / 100));
  world.remove(e, DivineCare);
  world.remove(e, Poison);
  world.remove(e, Ablaze);
  ctx.events.emit({ kind: 'savedByCare', entity: e });
  return left;
}

/** The misc slot of the balm `e` would use next: an opened one before a full one, then the lowest slot. */
function balmSlotOf(world: World, ctx: SystemContext, e: Entity): number | null {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  const goods = contentIndex(ctx.content).goods;
  let best: number | null = null;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot] ?? null;
    if (held === null || held.degreeOfUse >= ONE) continue;
    if (goods.get(held.goodType)?.equip?.mend === undefined) continue;
    if (held.degreeOfUse > ZERO) return slot;
    best ??= slot;
  }
  return best;
}

/**
 * Start one use of a carried balm in `e` when it lives under {@link MENDING_BELOW_PCT} of its max
 * hitpoints and no balm is at work in it. Answers whether one started.
 */
export function startMending(world: World, ctx: SystemContext, e: Entity): boolean {
  const health = world.tryGet(e, Health);
  if (health === undefined || health.hitpoints <= 0 || world.has(e, Mending)) return false;
  if (health.hitpoints * 100 >= health.max * MENDING_BELOW_PCT) return false;
  const slot = balmSlotOf(world, ctx, e);
  const held = slot === null ? null : world.get(e, Equipment).misc[slot];
  const mend = held == null ? undefined : contentIndex(ctx.content).goods.get(held.goodType)?.equip?.mend;
  if (slot === null || held == null || mend === undefined) return false;
  world.add(e, Mending, {
    pending: Math.trunc((health.max * mend.healthMaxPct) / 100),
    secondsLeft: mend.seconds,
  });
  spendSip(world, ctx, e, { slot, goodType: held.goodType });
  return true;
}
