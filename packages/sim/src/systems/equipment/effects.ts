import type { ContentSet, EquipClass, EquipFire, EquipPoison, EquipShock } from '@open-northland/data';
import {
  Equipment,
  type EquipmentData,
  type EquipmentSlot,
  FROST_BLOW_PCT,
  FrostBlows,
  Health,
  isLivingBody,
  rageDamageTakenPct,
  Settler,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import {
  raisedToolPct,
  settlerFightUnits,
  withDealtBonuses,
  withTakenBonuses,
} from '../progression/bonus.js';
import { isCarrierJob } from '../stores/index.js';
import { applyEquipWear, usesLeftOf, wearStepOf } from './wear.js';

// The worn-equipment effect reads: what a worn good grants its bearer, resolved from the content equip
// axis with no id-specific rules. A spent unit (degreeOfUse >= ONE) grants nothing.

const PERCENT = 100;

/** The content equip axis of the good in a live (non-spent) slot, or undefined. */
function liveEquipOf(content: ContentSet, slot: EquipmentSlot | null | undefined): EquipClass | undefined {
  if (slot == null || slot.degreeOfUse >= ONE) return undefined;
  return contentIndex(content).goods.get(slot.goodType)?.equip;
}

/** A permanent equipped hunger restore makes an ordered meal unnecessary. */
export function carriesFoodAmulet(world: World, content: ContentSet, e: Entity): boolean {
  return (world.tryGet(e, Equipment)?.misc ?? []).some((slot) => {
    const equip = liveEquipOf(content, slot);
    return !equip?.wears && (equip?.restorePct?.hunger ?? 0) > 0;
  });
}

type CarriedEffect =
  | 'damageDealtPct'
  | 'criticalHit'
  | 'damageTakenPct'
  | 'walkStepTicksSaved'
  | 'walkStepPenaltyPct'
  | 'frostOnHitPct'
  | 'fireOnHit'
  | 'shockOnHit'
  | 'holdsBodyNeeds'
  | 'hidesAfterSeconds'
  | 'ambush';

/** A carried effect of `e`'s misc row: the first live slot's value, so a second copy adds nothing. */
function carriedEffect<K extends CarriedEffect>(
  world: World,
  content: ContentSet,
  e: Entity,
  effect: K,
  equipment: Readonly<EquipmentData> | undefined = world.tryGet(e, Equipment),
): EquipClass[K] | undefined {
  const misc = equipment?.misc;
  if (misc === undefined) return undefined;
  // Indexed: each walker's leg start reads this, and a for-of hands out an iterator result per slot.
  for (let i = 0; i < misc.length; i++) {
    const value = liveEquipOf(content, misc[i])?.[effect];
    if (value !== undefined) return value;
  }
  return undefined;
}

/** A live good of a misc row, with what one of its equip effects says. */
export interface CarriedGood<K extends keyof EquipClass> {
  readonly slot: number;
  readonly goodType: number;
  readonly value: NonNullable<EquipClass[K]>;
}

/** The good of `e`'s misc row that answers for `effect`: the first live one, or null when none has it. */
export function carriedGoodWith<K extends keyof EquipClass>(
  world: World,
  content: ContentSet,
  e: Entity,
  effect: K,
): CarriedGood<K> | null {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return null;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    const value = liveEquipOf(content, held)?.[effect];
    if (held != null && value != null) return { slot, goodType: held.goodType, value };
  }
  return null;
}

/** Whether `striker` died before its blow or shot landed, so nothing it carries works for it. */
function isFallen(world: World, striker: Entity): boolean {
  const health = world.tryGet(striker, Health);
  return health !== undefined && health.hitpoints <= 0;
}

/** A blow's damage after its striker's carried effects, and what came up for it. */
export interface DealtBlow {
  readonly damage: number;
  readonly critical: boolean;
  /** The blow carries electricity: the bolt that may come down with it, and its `damage` if one does. */
  readonly charge?: { readonly bolt: EquipShock['bolt']; readonly boltDamage: number };
}

/** What a blow's electricity runs into: a body, or the metal armour on it. */
export type Conductor = 'body' | 'metal';

/**
 * A landed blow's damage after the striker's own raises. Original behavior, for a blow on any target: the
 * strength amulet scales it to its `damageDealtPct`, then the critical-hit amulet rolls, drawn only while
 * it is carried. Our rule: the striker's `fightUnits` (a melee blow's fight counter in stored units, else
 * 0) add their raise to the amulet's, and the sum applies once, truncating. A striker already dead carries
 * none. Our rule: into a `conductor` the thunder amulet adds its electricity to the same sum, and its bolt's
 * if one comes, which {@link boltStrikes} draws once the target's own cuts are known.
 */
export function damageDealtBy(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  damage: number,
  fightUnits = 0,
  conductor?: Conductor,
): DealtBlow {
  if (isFallen(world, attacker)) return { damage, critical: false };
  const dealtPct = carriedEffect(world, ctx.content, attacker, 'damageDealtPct');
  const shock =
    conductor === undefined || damage <= 0
      ? undefined
      : carriedEffect(world, ctx.content, attacker, 'shockOnHit');
  const criticalHit = carriedEffect(world, ctx.content, attacker, 'criticalHit');
  const critical = criticalHit !== undefined && ctx.rng.int(PERCENT) < criticalHit.chancePct;
  const raisedTo = (pct: number | undefined): number => {
    const raised = pct === undefined && fightUnits === 0 ? damage : withDealtBonuses(damage, fightUnits, pct);
    return critical ? Math.floor((raised * criticalHit.damagePct) / PERCENT) : raised;
  };
  if (shock === undefined) return { damage: raisedTo(dealtPct), critical };
  const factor = conductor === 'metal' ? shock.metalFactor : 1;
  const chargedPct = (dealtPct ?? PERCENT) + shock.damagePct * factor;
  const boltDamage = raisedTo(chargedPct + shock.bolt.damagePct * factor);
  return { damage: raisedTo(chargedPct), critical, charge: { bolt: shock.bolt, boltDamage } };
}

/** The tenths in a victim's full hitpoints, which a bolt's chance is counted by. */
export const HEALTH_TENTHS = 10;

/** Whether `bolt` comes down with a blow that takes `damage` of a victim's `fullHitpoints`. One draw. */
export function boltStrikes(
  ctx: SystemContext,
  bolt: EquipShock['bolt'],
  damage: number,
  fullHitpoints: number,
): boolean {
  return ctx.rng.int(fullHitpoints * PERCENT) < damage * HEALTH_TENTHS * bolt.chancePctPerTenth;
}

/** `damage` cut by a target's `damageTakenPct`, truncating. */
export function scaledTakenDamage(damage: number, takenPct: number): number {
  return Math.trunc((damage * takenPct) / PERCENT);
}

/**
 * The share of a blow's damage its target person takes, after the striker's effects. Original behavior:
 * the defence amulet scales it to its `damageTakenPct`. Our rule: the person's own fight experience cuts
 * it by up to 40%, multiplying with the amulet in one truncation, so full experience under a x0.6 amulet
 * takes x0.36, and a rage draught at work multiplies in its own share. Every blow on a person passes here
 * once, whatever struck it.
 */
export function damageTakenBy(world: World, ctx: SystemContext, target: Entity, damage: number): number {
  const carriedPct = carriedEffect(world, ctx.content, target, 'damageTakenPct') ?? PERCENT;
  const takenPct = Math.trunc((carriedPct * rageDamageTakenPct(world, target)) / PERCENT);
  return withTakenBonuses(damage, settlerFightUnits(world, target), takenPct);
}

/** Frost-on-hit scaling of `attacker` (percent of full frost per 100% of target max HP dealt), from its
 *  {@link FrostBlows} or a carried frost amulet; a dead attacker or one with neither returns 0. */
export function frostOnHitPctOf(world: World, content: ContentSet, attacker: Entity): number {
  if (isFallen(world, attacker)) return 0;
  const traitPct = world.has(attacker, FrostBlows) ? FROST_BLOW_PCT : 0;
  const amuletPct = carriedEffect(world, content, attacker, 'frostOnHitPct') ?? 0;
  return Math.max(traitPct, amuletPct);
}

/** The fire `attacker`'s blows strike with, from a carried fire amulet; a dead attacker's strike with none. */
export function fireOnHitOf(world: World, content: ContentSet, attacker: Entity): EquipFire | undefined {
  return isFallen(world, attacker) ? undefined : carriedEffect(world, content, attacker, 'fireOnHit');
}

/**
 * Spend one use of the poison `attacker` carries on a blow or shot at `victim` and answer it, or
 * undefined when he carries none live, is dead, or poison does not take in the victim. The lowest live
 * slot is opened first; a wearing vial loses one rated use.
 */
export function spendPoisonUse(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  victim: Entity,
): EquipPoison | undefined {
  if (!isLivingBody(world, victim) || isFallen(world, attacker)) return undefined;
  const vial = carriedGoodWith(world, ctx.content, attacker, 'poisonOnHit');
  if (vial === null) return undefined;
  applyEquipWear(world, attacker, 'misc', vial.slot, wearStepOf(ctx, vial.goodType));
  return vial.value;
}

/** Spend one use of the good `shooter` carries that sets a shot alight, and answer whether he had one
 *  live; a dead shooter's sets none. */
export function spendBurningShotUse(world: World, ctx: SystemContext, shooter: Entity): boolean {
  if (isFallen(world, shooter)) return false;
  const fire = carriedGoodWith(world, ctx.content, shooter, 'burningShots');
  if (fire === null) return false;
  applyEquipWear(world, shooter, 'misc', fire.slot, wearStepOf(ctx, fire.goodType));
  return true;
}

/** The fight effects `e`'s misc row carries, each as {@link damageDealtBy} and {@link damageTakenBy} read
 *  them: absent when no live slot grants it. */
export interface CarriedCombatEffects {
  readonly damageDealtPct: number | undefined;
  readonly criticalHit: EquipClass['criticalHit'];
  readonly damageTakenPct: number | undefined;
  readonly shockOnHit: EquipClass['shockOnHit'];
}

/** What a bearer of no live fight item carries, shared by every such answer. */
const NO_COMBAT_EFFECTS: CarriedCombatEffects = {
  damageDealtPct: undefined,
  criticalHit: undefined,
  damageTakenPct: undefined,
  shockOnHit: undefined,
};

export function carriedCombatEffects(world: World, content: ContentSet, e: Entity): CarriedCombatEffects {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return NO_COMBAT_EFFECTS;
  let damageDealtPct: number | undefined;
  let criticalHit: EquipClass['criticalHit'];
  let damageTakenPct: number | undefined;
  let shockOnHit: EquipClass['shockOnHit'];
  for (let i = 0; i < misc.length; i++) {
    const equip = liveEquipOf(content, misc[i]);
    if (equip === undefined) continue;
    damageDealtPct ??= equip.damageDealtPct;
    criticalHit ??= equip.criticalHit;
    damageTakenPct ??= equip.damageTakenPct;
    shockOnHit ??= equip.shockOnHit;
  }
  if (
    damageDealtPct === undefined &&
    criticalHit === undefined &&
    damageTakenPct === undefined &&
    shockOnHit === undefined
  ) {
    return NO_COMBAT_EFFECTS;
  }
  return { damageDealtPct, criticalHit, damageTakenPct, shockOnHit };
}

/** The hitpoints the healing potions in `e`'s misc row still hold: each live slot's sip of its bearer's
 *  `max` times the sips left, rounded up as a part-used potion still gives a whole sip. */
export function healingReserveOf(world: World, content: ContentSet, e: Entity, max: number): number {
  let reserve = 0;
  const misc = world.tryGet(e, Equipment)?.misc ?? [];
  for (let i = 0; i < misc.length; i++) {
    const slot = misc[i];
    if (slot === undefined) continue;
    const equip = liveEquipOf(content, slot);
    const sip = equip?.restorePct?.healthMax;
    if (slot == null || equip?.uses === undefined || sip === undefined) continue;
    reserve += Math.floor((max * sip) / PERCENT) * usesLeftOf(equip.uses, slot.degreeOfUse);
  }
  return reserve;
}

/** Ticks `e`'s carried items take off each walked step (the speed amulet's 2). `equipment` is `e`'s
 *  {@link Equipment} for a caller that already read it. */
export function carriedStepTicksSaved(
  world: World,
  content: ContentSet,
  e: Entity,
  equipment: Readonly<EquipmentData> | undefined = world.tryGet(e, Equipment),
): number {
  return carriedEffect(world, content, e, 'walkStepTicksSaved', equipment) ?? 0;
}

/** Percent of each step's penalties `e` pays: its carried items' share (the speed amulet's 50), else all. */
export function carriedStepPenaltyPct(
  world: World,
  content: ContentSet,
  e: Entity,
  equipment: Readonly<EquipmentData> | undefined = world.tryGet(e, Equipment),
): number {
  return carriedEffect(world, content, e, 'walkStepPenaltyPct', equipment) ?? PERCENT;
}

/** Whether `e` carries a good that holds its hunger and fatigue still (the wanderer's amulet). */
export function holdsBodyNeeds(world: World, content: ContentSet, e: Entity): boolean {
  return carriedEffect(world, content, e, 'holdsBodyNeeds') === true;
}

/** How many seconds `e` keeps still before a carried good hides him (the desert cloak), undefined without one. */
export function hidesAfterSeconds(world: World, content: ContentSet, e: Entity): number | undefined {
  return carriedEffect(world, content, e, 'hidesAfterSeconds');
}

/** What `e`'s first blow out of hiding gains by a carried good (the desert cloak), undefined without one. */
export function ambushOf(world: World, content: ContentSet, e: Entity): EquipClass['ambush'] {
  return carriedEffect(world, content, e, 'ambush');
}

/** Whether `operator` crafts for itself: a non-carrier with a trade. The shared gate for the tool credit
 *  and tool wear, since a carrier-run utility's delivery work is not crafting. */
export function isCraftingOperator(world: World, ctx: SystemContext, operator: Entity): boolean {
  const s = world.tryGet(operator, Settler);
  return s !== undefined && s.jobType !== null && !isCarrierJob(ctx, s.jobType);
}

/** A crafting operator's ADDITIVE per-cycle tool credit in whole percent of the recipe outputs (the
 *  schema's `productionBonusPct`). 0 for a carrier operator, a no/spent tool, or an unrated good. */
export function toolProductionBonusPct(world: World, ctx: SystemContext, operator: Entity): number {
  return isCraftingOperator(world, ctx, operator) ? wornToolBonusPct(world, ctx, operator) : 0;
}

/** The output bonus `worker`'s live tool is rated at, in whole percent; 0 for bare hands or an unrated good. */
export function wornToolBonusPct(world: World, ctx: SystemContext, worker: Entity): number {
  const tool = world.tryGet(worker, Equipment)?.tool ?? null;
  return liveEquipOf(ctx.content, tool)?.productionBonusPct ?? 0;
}

/** The work factor of bare hands, in percent: what a worker with no live tool works at. */
export const BARE_HANDS_WORK_FACTOR_PCT = 100;

/** A worker's tool work factor in percent for strokes and build swings (the schema's `workFactorPct`):
 *  bare hands for a no/spent tool or an unrated good. */
export function toolWorkFactorPct(world: World, ctx: SystemContext, worker: Entity): number {
  const tool = world.tryGet(worker, Equipment)?.tool ?? null;
  return liveEquipOf(ctx.content, tool)?.workFactorPct ?? BARE_HANDS_WORK_FACTOR_PCT;
}

/** The factor `worker` does strokes at `goodType` or, for null, build swings by: his tool's, and beside it what an
 *  experience raise adds once he reads full experience ({@link raisedToolPct}). */
export function strokeWorkFactorPct(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  goodType: number | null,
): number {
  return toolWorkFactorPct(world, ctx, worker) + raisedToolPct(world, ctx, worker, goodType);
}
