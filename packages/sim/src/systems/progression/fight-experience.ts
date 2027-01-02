import { DEFENCE_TRACK } from '@open-northland/data';
import { AnimalForm, isWildlife, Settler, SettlerProgress } from '../../components/index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import {
  carriedExperienceRaise,
  raisedExperience,
  spendExperienceRaise,
} from '../equipment/experience-raise.js';
import { declaresNoTrades, fightExperiencePctOf } from '../readviews/index.js';
import {
  accrueExperience,
  DEFENCE_EXPERIENCE_FULL,
  FIGHT_EXPERIENCE_FACTOR_SCALE,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
  FIGHT_EXPERIENCE_UNITS_PER_POINT,
  fightExperienceTypeFor,
  fightUnitsOfPoints,
} from './experience-counters.js';

const PERCENT = 100;

/** The raw XP the catapult bucket gains per landed hit. Original behavior. */
const CATAPULT_EXPERIENCE_PER_HIT = 1;
/** The raw XP the catapult bucket holds at most. Original behavior. */
const CATAPULT_EXPERIENCE_MAX = 10_000;

/** A blow-time rate: `points` earned per `seconds` of the attack clip a blow stands for. */
export interface FightPointsRate {
  readonly points: number;
  readonly seconds: number;
}

/**
 * Our rule: fight points are earned by blow time, not per blow, so a slow weapon earns as fast as a quick
 * one. A landed melee blow earns its striker 3/4 point per second of his own attack clip, a landed shot
 * 1/2 point per second of the shooter's, and every damaging blow on a person earns him 1/2 point per
 * second of the attacker's clip, whoever the attacker is.
 */
export const MELEE_BLOW_POINTS_RATE: FightPointsRate = { points: 3, seconds: 4 };
export const SHOT_POINTS_RATE: FightPointsRate = { points: 1, seconds: 2 };
export const BLOW_TAKEN_POINTS_RATE: FightPointsRate = { points: 1, seconds: 2 };
/** What a landed arrow from a building on alarm earns the person who shot it, on his defence counter. Our
 *  rule: half again a soldier's rate, as alarms are few. */
export const DEFENCE_SHOT_POINTS_RATE: FightPointsRate = { points: 3, seconds: 4 };

/** The stored units `rate` earns per tick of attack clip; whole by the choice of
 *  {@link FIGHT_EXPERIENCE_UNITS_PER_POINT}. */
export function fightUnitsPerClipTick(rate: FightPointsRate): number {
  return (FIGHT_EXPERIENCE_UNITS_PER_POINT * rate.points) / (rate.seconds * TICKS_PER_SECOND);
}

/** How a landed blow was delivered, which picks its striker's blow-time rate. */
export type FightBlowDelivery = 'melee' | 'shot';

/** What a landed blow struck: a person, a monster or a person in animal form (`living`), a wild or tame animal,
 *  or a structure (a building, a wall or palisade piece, a vehicle). */
export type FightBlowTarget = 'living' | 'animal' | 'structure';

/** What kind of body `target`, no structure, is to who strikes it or is struck by it. */
export function fightBodyOf(world: World, target: Entity): 'living' | 'animal' {
  return isWildlife(world, target) && !world.has(target, AnimalForm) ? 'animal' : 'living';
}

/** The fight points animals teach a person at most; past them only a fight with people does. Our rule:
 *  as far as the coin drill takes most nations. */
export const ANIMAL_FIGHT_POINTS_LIMIT = 50;

function personalFightLimit(against: FightBlowTarget): number {
  return against === 'animal' ? fightUnitsOfPoints(ANIMAL_FIGHT_POINTS_LIMIT) : FIGHT_EXPERIENCE_FULL_UNITS;
}

/**
 * Our rule: a blow or shot that lands on a structure earns its striker a quarter of what the same blow
 * earns on a living target. A quarter of a blow's units is whole only for a clip length that divides out
 * (a multiple of 4 ticks for melee, an even one for a shot), so it is rounded down: at most 3/4 of a unit,
 * 1/64 point, is lost per blow.
 */
export const STRUCTURE_BLOW_SHARE = { numerator: 1, denominator: 4 } as const;

/** The stored units a whole attack clip of `clipTicks` at `rate` earns its striker on `target`. */
function strikerFightUnits(rate: FightPointsRate, clipTicks: number, target: FightBlowTarget): number {
  const units = clipTicks * fightUnitsPerClipTick(rate);
  if (target !== 'structure') return units;
  return Math.floor((units * STRUCTURE_BLOW_SHARE.numerator) / STRUCTURE_BLOW_SHARE.denominator);
}

/** Which of its clip's `events` attack events a blow is (`event` counts from 0). A clip that lands several
 *  blows earns its blow time once, shared across them. */
export interface BlowShare {
  readonly event: number;
  readonly events: number;
}

/** A blow that stands for its whole clip: the only attack event, a shot from no clip, a building's. */
export const WHOLE_CLIP: BlowShare = { event: 0, events: 1 };

/**
 * Event `share.event`'s part of a whole clip's `units`: the clip's units cut at `floor(units * k / events)`,
 * so the events of one clip sum to exactly the clip's units and a remainder unit falls to a later event.
 */
function sharedFightUnits(units: number, share: BlowShare): number {
  const { event, events } = share;
  return Math.floor((units * (event + 1)) / events) - Math.floor((units * event) / events);
}

/**
 * The percent of a fight gain a person still earns at full fight experience. Our rule: what a blow earns
 * falls linearly with the counter it lands on, from the whole gain at 0 to this share at full, so the
 * counter fills slower the more it holds. The coin drill and a map's starting experience stay whole.
 */
export const FIGHT_GAIN_PCT_AT_FULL = 40;

/** The part of a fight gain of `units` a person whose counter holds `heldUnits` earns, rounded to the
 *  nearest unit. */
export function slowedFightUnits(units: number, heldUnits: number): number {
  const held = Math.min(Math.max(heldUnits, 0), FIGHT_EXPERIENCE_FULL_UNITS);
  const kept = FIGHT_EXPERIENCE_FACTOR_SCALE - (PERCENT - FIGHT_GAIN_PCT_AT_FULL) * held;
  return Math.floor((2 * units * kept + FIGHT_EXPERIENCE_FACTOR_SCALE) / (2 * FIGHT_EXPERIENCE_FACTOR_SCALE));
}

/** A fight gain of `units` at `pct` percent, rounded to the nearest unit, a half unit up. */
function nationFightUnits(units: number, pct: number): number {
  return Math.floor((2 * units * pct + PERCENT) / (2 * PERCENT));
}

/** Accrue this blow's `units` on settler `e`'s personal counter, scaled by his nation's
 *  `fightExperiencePct` ({@link nationFightUnits}), as far as fighting `against` such a body takes it. */
function accruePersonalFight(
  world: World,
  ctx: SystemContext,
  e: Entity,
  units: number,
  against: FightBlowTarget,
): void {
  const tribe = world.get(e, Settler).tribe;
  const gain = nationFightUnits(units, fightExperiencePctOf(ctx.content, tribe));
  accrueFight(world, ctx, e, FIGHT_EXPERIENCE_TYPE.PERSONAL, gain, personalFightLimit(against));
}

/** The rated uses of a carried raise (the parchment's {@link carriedExperienceRaise}) that each stored fight
 *  unit it adds spends, 288 a point, so one adds some 17 fight points. Our balance. */
export const RAISE_USES_PER_FIGHT_UNIT = 6;
/** The same for a raw point of the catapult bucket, whose aim is full at about as many points as the
 *  personal counter. */
const RAISE_USES_PER_CATAPULT_POINT = RAISE_USES_PER_FIGHT_UNIT * FIGHT_EXPERIENCE_UNITS_PER_POINT;

/** Accrue `earned` on the fight `counter` of `e` under `limit`, at the percent a carried raise gives; the raise
 *  spends `usesEach` for every unit it added. */
function accrueRaised(
  world: World,
  ctx: SystemContext,
  e: Entity,
  counter: number,
  earned: number,
  limit: number,
  usesEach: number,
): void {
  const raise = carriedExperienceRaise(world, ctx.content, e);
  const gained = accrueExperience(world, e, counter, raisedExperience(earned, raise?.pct ?? PERCENT), limit);
  if (raise !== undefined) spendExperienceRaise(world, e, raise, (gained - earned) * usesEach);
}

/** Accrue a fight gain of `units` on `counter` of `e` under `limit`: slowed by what the counter holds, then
 *  raised by what he carries. */
function accrueFight(
  world: World,
  ctx: SystemContext,
  e: Entity,
  counter: number,
  units: number,
  limit: number,
): void {
  const held = world.tryGet(e, SettlerProgress)?.experience.get(counter) ?? 0;
  if (held >= limit) return; // past what this fight teaches: a gain under the limit would take from him
  accrueRaised(world, ctx, e, counter, slowedFightUnits(units, held), limit, RAISE_USES_PER_FIGHT_UNIT);
}

/** Whether fighting may train `e` at all. Wildlife never levels, and a tribe that is no civilization
 *  reaches no rung, so the points would be hashed state nothing reads. */
function earnsFightExperience(world: World, ctx: SystemContext, e: Entity): boolean {
  const s = world.tryGet(e, Settler);
  return s !== undefined && !isWildlife(world, e) && !declaresNoTrades(ctx.content, s.tribe);
}

/**
 * Grant an attacker fight XP for a landed hit, melee or ranged. The catapult bucket gains one raw point
 * per hit under {@link CATAPULT_EXPERIENCE_MAX}; the personal counter gains the blow time of `clipTicks`,
 * the attacker's own attack clip, at the `delivery`'s rate and the `target`'s share
 * ({@link strikerFightUnits}), cut to this blow's `share` of the clip and slowed by what it holds
 * ({@link slowedFightUnits}), under {@link FIGHT_EXPERIENCE_FULL_UNITS}, or off an animal under
 * {@link ANIMAL_FIGHT_POINTS_LIMIT}. A carried raise adds to either.
 */
export function grantFightExperience(
  world: World,
  ctx: SystemContext,
  attacker: Entity,
  weaponMainType: number | undefined,
  delivery: FightBlowDelivery,
  clipTicks: number,
  target: FightBlowTarget,
  share: BlowShare,
): void {
  if (weaponMainType === undefined) return;
  if (!earnsFightExperience(world, ctx, attacker)) return;
  const bucket = fightExperienceTypeFor(weaponMainType);
  if (bucket === FIGHT_EXPERIENCE_TYPE.CATAPULT) {
    accrueRaised(
      world,
      ctx,
      attacker,
      bucket,
      CATAPULT_EXPERIENCE_PER_HIT,
      CATAPULT_EXPERIENCE_MAX,
      RAISE_USES_PER_CATAPULT_POINT,
    );
  } else if (bucket === FIGHT_EXPERIENCE_TYPE.PERSONAL) {
    const rate = delivery === 'melee' ? MELEE_BLOW_POINTS_RATE : SHOT_POINTS_RATE;
    accruePersonalFight(
      world,
      ctx,
      attacker,
      sharedFightUnits(strikerFightUnits(rate, clipTicks, target), share),
      target,
    );
  }
}

/** Grant person `victim` the personal fight XP of a blow of `attacker` that wounded him: his `share` of the blow
 *  time of `clipTicks`, the attacker's attack cadence, at {@link BLOW_TAKEN_POINTS_RATE}, slowed by what he
 *  holds, and off an animal under {@link ANIMAL_FIGHT_POINTS_LIMIT}. */
export function grantBlowTakenExperience(
  world: World,
  ctx: SystemContext,
  victim: Entity,
  attacker: Entity,
  clipTicks: number,
  share: BlowShare,
): void {
  if (!earnsFightExperience(world, ctx, victim)) return;
  accruePersonalFight(
    world,
    ctx,
    victim,
    sharedFightUnits(clipTicks * fightUnitsPerClipTick(BLOW_TAKEN_POINTS_RATE), share),
    fightBodyOf(world, attacker),
  );
}

/** {@link DEFENCE_EXPERIENCE_FULL} in the counter's stored units, a point's as the fight counter's. */
export const DEFENCE_EXPERIENCE_FULL_UNITS = DEFENCE_EXPERIENCE_FULL * FIGHT_EXPERIENCE_UNITS_PER_POINT;

/**
 * Grant `defender`, who shot a building's arrow in an alarm, the defence points of its landing on a `target`:
 * its blow time of `clipTicks` at {@link DEFENCE_SHOT_POINTS_RATE}, raised by his nation's fight experience
 * bonus and slowed by what he holds as a fight gain is, under {@link DEFENCE_EXPERIENCE_FULL}. A nation that
 * learns to fight slower makes up for it by drilling, which the sheltering never do, so its cut stays off. It
 * trains no fight experience, so an alarm drills no army. Our rule.
 */
export function grantDefenceExperience(
  world: World,
  ctx: SystemContext,
  defender: Entity,
  clipTicks: number,
  target: FightBlowTarget,
): void {
  if (!earnsFightExperience(world, ctx, defender)) return;
  const bonusPct = Math.max(PERCENT, fightExperiencePctOf(ctx.content, world.get(defender, Settler).tribe));
  const gain = nationFightUnits(strikerFightUnits(DEFENCE_SHOT_POINTS_RATE, clipTicks, target), bonusPct);
  accrueFight(world, ctx, defender, DEFENCE_TRACK, gain, DEFENCE_EXPERIENCE_FULL_UNITS);
}

/** Add a coin drill's `points` to `settler`'s personal fight counter, capped at {@link FIGHT_EXPERIENCE_FULL}.
 *  A carried raise adds nothing to them. Our rule.
 *  A script that bars him from getting better (`MISSIONS.md`, behaviour bit 11) bars this too. */
export function grantDrillPoints(world: World, settler: Entity, points: number): void {
  accrueExperience(
    world,
    settler,
    FIGHT_EXPERIENCE_TYPE.PERSONAL,
    fightUnitsOfPoints(points),
    FIGHT_EXPERIENCE_FULL_UNITS,
  );
}
