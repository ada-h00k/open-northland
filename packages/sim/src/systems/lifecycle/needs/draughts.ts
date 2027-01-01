import type { ContentSet } from '@open-northland/data';
import {
  Carrying,
  Chat,
  clearNeedOrder,
  Equipment,
  Fleeing,
  Frightened,
  NeedOrder,
  NoRegeneration,
  Owner,
  ownerOf,
  PathFollow,
  PathRoute,
  PickupClaim,
  pullsHaulingCart,
  recordEnergyAid,
  SettlerNeeds,
  type SettlerNeedsView,
  Sheltering,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { type Fixed, fx, ZERO } from '../../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { HalfCellNode } from '../../../nav/halfcell.js';
import type { BattleFront } from '../../conflict/battle-alert.js';
import type { SystemContext } from '../../context.js';
import {
  type CarriedDraught,
  draughtFor,
  holdsBodyNeeds,
  isCarriedMeal,
  liveUnitAt,
  spendSip,
} from '../../equipment/index.js';
import { isCandyMeal, settlerIdentity } from '../../readviews/index.js';
import { startDrink } from '../../settlers/atomics/start.js';
import { carriesNeeds } from './drain-class.js';
import { companyHeld, drainReliefCovers, mutNeeds, needLevel, startDrainRelief } from './levels.js';
import {
  applyNeedUnits,
  COMPANY_DRINK_THRESHOLD,
  NEED_DRIVE_THRESHOLD,
  NEED_OVERFILL_FLOOR,
  NEED_RESERVE_UNITS,
  needBar,
} from './scale.js';

/** A restore percent in need reserve units. */
const reserveUnits = (pct: number): number => (pct * NEED_RESERVE_UNITS) / 100;

/** Whether a bar stands at the drive level, asked of a bar's stored value or its derived one alike: the drive
 *  level is one of {@link NEED_BAND_THRESHOLDS}. */
const pressing = (level: Fixed): boolean => level >= NEED_DRIVE_THRESHOLD;

/** The bars a carried draught restores, hunger first. */
type DraughtBar = 'hunger' | 'fatigue';
const DRAUGHT_BARS: readonly DraughtBar[] = ['hunger', 'fatigue'];

/** Percent of a bar left when its bearer drinks for a drain relief, early enough that the relief runs
 *  before hunger or fatigue drives him. Our rule. */
export const DRAIN_RELIEF_DRINK_PCT = 70;

/** {@link DRAIN_RELIEF_DRINK_PCT} in reserve units. */
export const DRAIN_RELIEF_DRINK_UNITS = reserveUnits(DRAIN_RELIEF_DRINK_PCT);

/** The deficit at which a draught is taken for its drain relief (mead), while no relief runs. */
export const DRAIN_RELIEF_DRINK_LEVEL: Fixed = needBar(NEED_RESERVE_UNITS - DRAIN_RELIEF_DRINK_UNITS);

/** Reserve units past that level a `late` stop waits, a short grace far above the drive level. Our rule, an
 *  approximation of where: mead is drunk on the way, not in a doorway or at the bench, so a free walk gets
 *  to take the stop first. */
const LATE_DRINK_UNITS = 500;
const LATE_DRINK_GRACE: Fixed = needBar(LATE_DRINK_UNITS);

/** The level a settler drinks at where it stands rather than on its next walk, and a loaded walker stops
 *  at on the way. */
export const DRINK_IN_PLACE_LEVEL: Fixed = fx.add(DRAIN_RELIEF_DRINK_LEVEL, LATE_DRINK_GRACE);

/** Whether a stop to drink is asked for as soon as the draught is due, or `late`, at
 *  {@link DRINK_IN_PLACE_LEVEL}. */
export type DrinkStop = 'due' | 'late';

function drinkLevel(stop: DrinkStop): Fixed {
  return stop === 'late' ? DRINK_IN_PLACE_LEVEL : DRAIN_RELIEF_DRINK_LEVEL;
}

/** Legs a stop for mead keeps clear of at either end of a route, so it is not taken in a doorway.
 *  Approximation: two legs make about one cell. */
const DRINK_STOP_CLEARANCE_LEGS = 2;

/**
 * Drink one carried draught for each of hunger and fatigue whose bar is at the drive level, hunger first,
 * where the settler stands and without stopping what it does. A draught its bearer stops for is left to
 * {@link stopToDrink}. Original behavior: checked whenever the settler plans and at every node it walks
 * onto, before any other answer to the need, and never while a player's need order is pending.
 */
export function drinkPressingDraughts(world: World, ctx: SystemContext, e: Entity): void {
  const bars = world.tryGet(e, SettlerNeeds);
  if (bars === undefined || !(pressing(bars.hunger) || pressing(bars.fatigue))) return;
  if (world.has(e, NeedOrder) || !carriesNeeds(world, ctx.content, e)) return;
  for (const need of DRAUGHT_BARS) {
    if (!pressing(world.get(e, SettlerNeeds)[need])) continue;
    const draught = draughtFor(world, ctx, e, need);
    if (draught !== null) sip(world, ctx, e, draught);
  }
}

/**
 * {@link drinkPressingDraughts} for a settler nobody sees, a rider inside a ship standing at `at`: the
 * draught it would stop for on land is sipped at once too, as there is no clip to play, under the same
 * rule for a soldier whose regeneration is prohibited ({@link stoppingDraughtDue}).
 */
export function drinkPressingDraughtsUnseen(
  world: World,
  ctx: SystemContext,
  front: BattleFront,
  e: Entity,
  at: HalfCellNode,
): void {
  drinkPressingDraughts(world, ctx, e);
  const draught = stoppingDraughtDue(world, ctx, front, e, { stop: 'due' }, at);
  if (draught !== null) takeDraught(world, ctx, e, draught);
}

/** Whether `e` carries a draught due to be taken where it stops, the battle alert not asked: what
 *  {@link drinkPressingDraughtsUnseen} needs before it can sip one. */
export function stoppingDrinkMayBeDue(world: World, ctx: SystemContext, e: Entity): boolean {
  return carriedStoppingDraughtDue(world, ctx, e, { stop: 'due' }) !== null;
}

/** What a stop takes from the bag. */
interface StopTakes {
  readonly stop: DrinkStop;
  /** Carried food stays in the bag: a better meal waits close by, or the walk leads to one. */
  readonly sparesMeal?: boolean;
}

/**
 * The draught `e`, standing at `at` (its own node unless given), would stop for, or null. One with a drain
 * relief (mead) is due while no relief runs, no carried good holds both bars still, and hunger or fatigue has
 * fallen to the level `stop` names; failing that, a meal (carried food) is due when hunger is at the drive
 * level, a relief running or not. While a player's need order is pending only a meal is due, for an order to
 * eat, whatever the bar reads: mead, which only slows the bars, waits for the order to be answered. Owner's
 * rule: a soldier whose regeneration the player prohibited stops only while
 * the battle alert does not hold it, with no fight and no enemy it sees near, so it never stands eating or
 * drinking in the line, unless the player ordered the need answered. A caller that will not stop for the
 * draught passes no `front`, and such a soldier is held without asking it.
 */
function stoppingDraughtDue(
  world: World,
  ctx: SystemContext,
  front: BattleFront | null,
  e: Entity,
  takes: StopTakes,
  at?: HalfCellNode,
): CarriedDraught | null {
  const draught = carriedStoppingDraughtDue(world, ctx, e, takes);
  // Asked last: the alert may sweep the settlers.
  if (draught === null || !world.has(e, NoRegeneration) || world.has(e, NeedOrder)) return draught;
  return front === null || battleHolds(world, front, e, at) ? null : draught;
}

/** {@link stoppingDraughtDue} before the battle alert is asked. */
function carriedStoppingDraughtDue(
  world: World,
  ctx: SystemContext,
  e: Entity,
  { stop, sparesMeal = false }: StopTakes,
): CarriedDraught | null {
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined) return null;
  const ordered = world.tryGet(e, NeedOrder)?.need;
  if (ordered !== undefined) return ordered === 'hunger' && !sparesMeal ? carriedMeal(world, ctx, e) : null;
  // Asked whenever a settler plans, so the bars answer first, then the misc row: few carry anything there.
  const hunger = needLevel(needs, 'hunger', ctx.tick);
  const fatigue = needLevel(needs, 'fatigue', ctx.tick);
  const level = drinkLevel(stop);
  const relief = (hunger >= level || fatigue >= level) && !drainReliefCovers(needs, ctx.tick);
  const hungry = pressing(hunger) && !sparesMeal;
  if (!(relief || hungry) || !carriesMisc(world, e)) return null;
  if (!carriesNeeds(world, ctx.content, e)) return null;
  if (relief && !holdsBodyNeeds(world, ctx.content, e)) {
    const draught = draughtFor(world, ctx, e, 'drainRelief');
    if (draught !== null) return draught;
  }
  return hungry ? draughtFor(world, ctx, e, 'meal') : null;
}

/** The food `e` carries in its bag and would eat on a stop, or null. */
export function carriedMeal(world: World, ctx: SystemContext, e: Entity): CarriedDraught | null {
  if (!carriesMisc(world, e) || !carriesNeeds(world, ctx.content, e)) return null;
  return draughtFor(world, ctx, e, 'meal');
}

/** Whether the battle alert holds `e` at `at`, or where it stands; an unowned settler has no side to read
 *  it for, so it is held. */
function battleHolds(world: World, front: BattleFront, e: Entity, at: HalfCellNode | undefined): boolean {
  const player = world.tryGet(e, Owner)?.player;
  if (player === undefined) return true;
  return at === undefined ? front.holdsRest(e, player) : front.holdsRestAt(e, player, at);
}

/** Start drinking where `e` stands the draught it stops for ({@link stoppingDraughtDue}), its food left in
 *  the bag when it `sparesMeal`; false when none is due. */
export function stopToDrink(
  world: World,
  ctx: SystemContext,
  front: BattleFront,
  e: Entity,
  stop: DrinkStop,
  sparesMeal = false,
): boolean {
  const draught = stoppingDraughtDue(world, ctx, front, e, { stop, sparesMeal });
  if (draught === null) return false;
  beginDrink(world, ctx, e, draught);
  return true;
}

/**
 * The draught walker `e` stops for on the stop of its route it stands on, or null. Only on a stop at least
 * {@link DRINK_STOP_CLEARANCE_LEGS} legs from both ends of the route, never in flight or on the way to
 * cover, and as soon as the draught is due unless it carries a load or pulls its hauling cart, which the
 * eat clip would hide: such a walker stops `late`. Owner's rule: mead is drunk and carried food eaten on
 * the way, not on arrival; on the way to a cake the food stays in the bag.
 * The caller drops or parks the walk before {@link beginDrink}.
 */
export function drinkDueOnTheWay(
  world: World,
  ctx: SystemContext,
  front: BattleFront | null,
  e: Entity,
): CarriedDraught | null {
  // Asked at every stop of every walk, so the bars and the misc row answer first.
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined) return null;
  const dueLevel = drainReliefCovers(needs, ctx.tick) ? NEED_DRIVE_THRESHOLD : DRAIN_RELIEF_DRINK_LEVEL;
  if (!anyAtOrPast(needs, dueLevel, ctx.tick) || !carriesMisc(world, e)) return null;
  if (world.has(e, Fleeing) || world.has(e, Frightened) || world.has(e, Sheltering)) return null;
  const at = (world.tryGet(e, PathFollow)?.index ?? 0) - 1;
  const stops = world.tryGet(e, PathRoute)?.nodes.length ?? 0;
  if (at < DRINK_STOP_CLEARANCE_LEGS || stops - 1 - at < DRINK_STOP_CLEARANCE_LEGS) return null;
  const loaded = world.has(e, Carrying) || pullsHaulingCart(world, e);
  const sparesMeal = walksToCandy(world, ctx.content, e);
  return stoppingDraughtDue(world, ctx, front, e, { stop: loaded ? 'late' : 'due', sparesMeal });
}

/** Whether `e` walks to a store for the cake it has claimed there. */
function walksToCandy(world: World, content: ContentSet, e: Entity): boolean {
  const claim = world.tryGet(e, PickupClaim);
  return claim !== undefined && isCandyMeal(content, claim.goodType);
}

/** Whether any misc place of `e` holds a good. */
function carriesMisc(world: World, e: Entity): boolean {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return false;
  for (let slot = 0; slot < misc.length; slot++) if (misc[slot] != null) return true;
  return false;
}

/** Start one use of `draught` on the eat clip where `e` stands. */
export function beginDrink(world: World, ctx: SystemContext, e: Entity, draught: CarriedDraught): void {
  startDrink(world, ctx, e, settlerIdentity(world, ctx.content, e), draught);
}

/**
 * Start a sip of the company draught `e` carries, between two tasks and with its hands free, once its
 * company bar has fallen to {@link COMPANY_DRINK_THRESHOLD} and no earlier sip still holds it; false when
 * none is due. A settler whose company bar does not fall, a fighter, never drinks one, and neither does
 * one the player ordered to answer a need. Our rule.
 */
export function stopForCompanyDraught(world: World, ctx: SystemContext, e: Entity): boolean {
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined || companyHeld(needs, ctx.tick + 1)) return false;
  // A fighter's company bar does not fall.
  if (needs.drain !== 'all' && needs.drain !== 'company') return false;
  if (needLevel(needs, 'enjoyment', ctx.tick) < COMPANY_DRINK_THRESHOLD) return false;
  // A chat under way refills the bar a sip would only hold, and a drink would end it for both.
  if (world.has(e, Chat)) return false;
  if (world.has(e, NeedOrder) || world.has(e, Carrying) || pullsHaulingCart(world, e)) return false;
  const draught = draughtFor(world, ctx, e, 'companyHold');
  if (draught === null) return false;
  beginDrink(world, ctx, e, draught);
  return true;
}

/** Whether hunger or fatigue stands at or past `level`. */
function anyAtOrPast(needs: SettlerNeedsView, level: Fixed, tick: number): boolean {
  return needLevel(needs, 'hunger', tick) >= level || needLevel(needs, 'fatigue', tick) >= level;
}

/** The sip a finished drink clip lands: one of the draught of `goodType` in misc `slot`, while it is still
 *  there with a sip left. A meal out of the bag takes a pinch of carried spices, as any meal does. */
export function drinkSip(world: World, ctx: SystemContext, e: Entity, slot: number, goodType: number): void {
  if (liveUnitAt(world.tryGet(e, Equipment)?.misc[slot], goodType) === undefined) return;
  const equip = contentIndex(ctx.content).goods.get(goodType)?.equip;
  if (equip !== undefined) takeDraught(world, ctx, e, { slot, goodType, equip });
}

/** {@link sip} a draught its bearer stopped for, and season it when it is a meal. */
function takeDraught(world: World, ctx: SystemContext, e: Entity, draught: CarriedDraught): void {
  sip(world, ctx, e, draught);
  if (isCarriedMeal(draught.equip)) seasonMeal(world, ctx, e);
}

/** Season the meal `e` just ate, a bush's included, with one use of a carried good that adds to meals
 *  (spices): Energy and Stamina gain its `mealBonusPct` on top of the meal. An opened unit goes first. A
 *  use whose Energy the bar could not hold whole, past the reserve it banks above full, stays for a later
 *  meal. Our rule. */
export function seasonMeal(world: World, ctx: SystemContext, e: Entity): void {
  if (!carriesMisc(world, e)) return;
  const draught = draughtFor(world, ctx, e, 'mealBonus');
  const bonus = draught?.equip.mealBonusPct;
  if (draught === null || bonus === undefined) return;
  const fed = fx.sub(
    needLevel(world.get(e, SettlerNeeds), 'hunger', ctx.tick),
    needBar(reserveUnits(bonus.hunger)),
  );
  if (fed < NEED_OVERFILL_FLOOR) return;
  const s = mutNeeds(world, e, ctx.tick);
  const before = s.hunger;
  s.hunger = applyNeedUnits(before, reserveUnits(bonus.hunger));
  s.fatigue = applyNeedUnits(s.fatigue, reserveUnits(bonus.fatigue));
  recordEnergyAid(world, ownerOf(world, e), draught.goodType, 1, fx.sub(before, s.hunger));
  spendSip(world, ctx, e, draught);
}

/** One use gives everything its good names: every bar it restores, so a draught taken for hunger also
 *  rests, the drain relief it starts, and the hold it puts on the company bar. A bar it restores answers
 *  a player's order for that need. */
function sip(world: World, ctx: SystemContext, e: Entity, draught: CarriedDraught): void {
  const { restorePct, needDrainRelief, companyHoldSeconds } = draught.equip;
  let fed: Fixed = ZERO;
  if (restorePct?.hunger !== undefined || restorePct?.fatigue !== undefined) {
    const s = mutNeeds(world, e, ctx.tick);
    if (restorePct.hunger !== undefined) {
      const before = s.hunger;
      s.hunger = applyNeedUnits(before, reserveUnits(restorePct.hunger));
      fed = fx.sub(before, s.hunger);
      clearNeedOrder(world, e, 'hunger');
    }
    if (restorePct.fatigue !== undefined) {
      s.fatigue = applyNeedUnits(s.fatigue, reserveUnits(restorePct.fatigue));
      clearNeedOrder(world, e, 'fatigue');
    }
  }
  if (needDrainRelief !== undefined) {
    startDrainRelief(world, e, ctx.tick, needDrainRelief, draught.goodType);
    recordEnergyAid(world, ownerOf(world, e), draught.goodType, 1, fed);
  }
  if (companyHoldSeconds !== undefined) {
    mutNeeds(world, e, ctx.tick).companyHeldThrough = ctx.tick + companyHoldSeconds * TICKS_PER_SECOND;
  }
  spendSip(world, ctx, e, draught);
}
