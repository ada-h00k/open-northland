import {
  type NeedDrain,
  type NeedKind,
  type NeedLevels,
  ownerOf,
  recordEnergyAid,
  recordHunger,
  SettlerNeeds,
  type SettlerNeedsState,
  type SettlerNeedsView,
  STANDARD_RULE_PCT,
  WalkToll,
} from '../../../components/index.js';
import { type Fixed, fx, ONE, ULP, ZERO } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import {
  applyNeedUnits,
  COMPANY_DRAIN_DENOMINATOR,
  COMPANY_DRAIN_NUMERATOR,
  clampNeed,
  HUNDRED_TICKS,
  NEED_CRITICAL_THRESHOLD,
  NEED_DRAIN_UNITS_PER_TICK,
  NEED_DRIVE_THRESHOLD,
  NEED_RESERVE_UNITS,
  NEED_SATED_THRESHOLD,
  needBar,
  WALK_DRAIN_UNITS_PER_HUNDRED_TICKS,
} from './scale.js';

// A draining bar is stored as its level at `asOf` and derived on read: through tick t it reads
// min(ONE, level + rise(t) - rise(asOf)), where rise(t) is the drain from tick zero through t at the
// bar's rate, truncated once. Measured from tick zero, a rise split at any tick sums to the rise across
// it, so a rebase neither loses nor gains a fraction of a pass. At the standard rate rise(t) is
// t * DRAIN_RISE: exactly what t clamped one-step drains produce, since a stored bar never exceeds ONE.
// The rate is the host's needs rate match rule, which the original does not have.
//
// Every read and write names the tick the drain has run through: `ctx.tick` in a system after the needs
// pass, `ctx.tick - 1` in one before it (the command system), the snapshot's tick outside the sim.

/** The deficit one drain pass adds: {@link NEED_DRAIN_UNITS_PER_TICK} reserve units off the bar. */
export const DRAIN_RISE: Fixed = fx.sub(ZERO, needBar(-NEED_DRAIN_UNITS_PER_TICK));

/**
 * The levels the needs pass rewrites a draining bar at when it rises to them, so a stored bar always sits
 * on the same side of each as the bar it derives to. A reader without the tick, such as a snapshot index
 * predicate, or one on a hot path may compare the stored bar against these.
 */
export const NEED_BAND_THRESHOLDS: readonly Fixed[] = [
  NEED_SATED_THRESHOLD,
  NEED_DRIVE_THRESHOLD,
  NEED_CRITICAL_THRESHOLD,
  ONE,
];

function drains(drain: NeedDrain, need: NeedKind): boolean {
  switch (need) {
    case 'piety':
      return false;
    case 'enjoyment':
      return drainsCompany(drain);
    case 'hunger':
      return drain === 'hunger' || drainsBody(drain);
    case 'fatigue':
      return drainsBody(drain);
  }
}

/** The bars some drain raises ({@link drains}). */
const DRAINED_BARS: readonly NeedKind[] = ['hunger', 'fatigue', 'enjoyment'];

/** Whether `drain` raises hunger and fatigue. */
export function drainsBody(drain: NeedDrain): boolean {
  return drain === 'body' || drain === 'all';
}

/** Whether `drain` raises enjoyment. */
function drainsCompany(drain: NeedDrain): boolean {
  return drain === 'all' || drain === 'company';
}

/** The percent of the standard drain `needs` rises at. */
function drainPctOf(needs: SettlerNeedsView): number {
  return needs.drainPct ?? STANDARD_RULE_PCT;
}

/** What the company bar's rate is counted per, beside {@link ownPctOf}: whole numbers both, so the bar's
 *  ratio to the body bars' drain costs no fraction. */
const COMPANY_DRAIN_PER = STANDARD_RULE_PCT * COMPANY_DRAIN_DENOMINATOR;

/** What `need`'s rate is counted per: a hundred for a percent, more for the company bar. */
function perOf(need: NeedKind): number {
  return need === 'enjoyment' ? COMPANY_DRAIN_PER : STANDARD_RULE_PCT;
}

/** The parts in {@link perOf} of the standard drain `needs`' bar of `need` rises at with nothing easing it. */
function ownPctOf(needs: SettlerNeedsView, need: NeedKind): number {
  return need === 'enjoyment' ? drainPctOf(needs) * COMPANY_DRAIN_NUMERATOR : drainPctOf(needs);
}

/** The deficit the drain adds from tick zero through the pass of `tick` at `pct` parts in `per` of the
 *  standard rate. */
function riseThrough(tick: number, pct: number, per: number): Fixed {
  // The standard rate: the same value undivided.
  if (pct === per) return fx.mulInt(DRAIN_RISE, tick);
  return fx.div(fx.mulInt(DRAIN_RISE, tick * pct), fx.fromInt(per));
}

/** The percent of the standard drain hunger and fatigue rise at under `needs`' relief, truncated. */
function relievedPctOf(needs: SettlerNeedsView, reliefPct: number): number {
  return easedPct(drainPctOf(needs), reliefPct);
}

/** `pct` eased by a relief of `reliefPct`, truncated. */
function easedPct(pct: number, reliefPct: number): number {
  return Math.trunc((pct * (STANDARD_RULE_PCT - reliefPct)) / STANDARD_RULE_PCT);
}

/** The last tick whose drain pass is eased for `needs`' bar of `need`, or undefined: a relief slows hunger
 *  and fatigue, a company draught holds the company bar. */
function easedUntilFor(needs: SettlerNeedsView, need: NeedKind): number | undefined {
  if (need === 'enjoyment') return needs.companyHeldThrough;
  return need === 'hunger' || need === 'fatigue' ? needs.reliefUntil : undefined;
}

/** The rate `needs`' bar of `need` rises at through {@link easedUntilFor}, in parts of {@link perOf}: the
 *  relieved rate for hunger and fatigue, nothing for a held company bar. */
function easedPctFor(needs: SettlerNeedsView, need: NeedKind): number {
  return need === 'enjoyment' ? 0 : relievedPctOf(needs, needs.reliefPct ?? 0);
}

/** Whether a company draught holds `needs`' company bar still at the drain pass of `tick`. */
export function companyHeld(needs: SettlerNeedsView, tick: number): boolean {
  return needs.companyHeldThrough !== undefined && tick <= needs.companyHeldThrough;
}

/** Whether a drain relief covers `tick` for `needs`: its drain pass and its clip events are eased. */
export function drainReliefCovers(needs: SettlerNeedsView, tick: number): boolean {
  return needs.reliefUntil !== undefined && tick <= needs.reliefUntil;
}

/** The percent the relief covering `tick` takes off what hunger and fatigue lose; 0 when none does. */
export function drainReliefPctAt(needs: SettlerNeedsView, tick: number): number {
  return drainReliefCovers(needs, tick) ? (needs.reliefPct ?? 0) : 0;
}

/**
 * The deficit a walking leg of `legTicks` adds to hunger and to fatigue each:
 * {@link WALK_DRAIN_UNITS_PER_HUNDRED_TICKS} at the match's `ratePct`, eased by a relief of `reliefPct` as
 * the drain over time is, rounded to the nearest quantum so short legs lose no fraction on average.
 */
export function walkLegRise(ratePct: number, reliefPct: number, legTicks: number): Fixed {
  const pct = easedPct(ratePct, reliefPct);
  const twice = fx.div(
    fx.fromInt(legTicks * WALK_DRAIN_UNITS_PER_HUNDRED_TICKS * pct),
    fx.fromInt((HUNDRED_TICKS * STANDARD_RULE_PCT * NEED_RESERVE_UNITS) / 2),
  );
  return fx.div(fx.add(twice, ULP), fx.fromInt(2));
}

/** The deficit the drain passes of the `ticks` ticks after `from` add to `needs`' bar of `need` at its
 *  stored rate and relief, up to a pinned bar; nothing for a bar its drain leaves still. */
function drainOver(needs: SettlerNeedsView, need: NeedKind, from: number, ticks: number): Fixed {
  if (!drains(needs.drain, need)) return ZERO;
  const room = fx.sub(ONE, needLevel(needs, need, from));
  return room <= ZERO ? ZERO : fx.min(riseBetween(needs, need, from, from + ticks), room);
}

/** The drain passes the relief covering `tick` still eases, that tick's included; 0 when none does. */
export function drainReliefTicksLeft(needs: SettlerNeedsView, tick: number): number {
  return needs.reliefUntil === undefined || tick > needs.reliefUntil ? 0 : needs.reliefUntil - tick + 1;
}

/**
 * The deficit the drain passes after tick `from` through tick `to` add to `needs`' bar of `need`: the
 * passes a relief or a company draught covers at the eased rate, the rest at the bar's own. Each rate's
 * rise is measured from tick zero, so the sum splits at any tick like a single rate's.
 */
function riseBetween(needs: SettlerNeedsView, need: NeedKind, from: number, to: number): Fixed {
  const pct = ownPctOf(needs, need);
  const per = perOf(need);
  const until = easedUntilFor(needs, need);
  if (until === undefined || until <= from) {
    return fx.sub(riseThrough(to, pct, per), riseThrough(from, pct, per));
  }
  const eased = easedPctFor(needs, need);
  const split = Math.min(to, until);
  return fx.add(
    fx.sub(riseThrough(split, eased, per), riseThrough(from, eased, per)),
    fx.sub(riseThrough(to, pct, per), riseThrough(split, pct, per)),
  );
}

/** The {@link SettlerNeedsState.drainPct} the needs pass stores for bars under `drain` in a match whose
 *  needs rate is `ratePct`: absent while nothing drains and at the standard rate. */
export function storedDrainPct(drain: NeedDrain, ratePct: number): number | undefined {
  return drain === 'none' || drain === 'held' || ratePct === STANDARD_RULE_PCT ? undefined : ratePct;
}

/** `need`'s bar once the drain pass of tick `drainedThrough` has run. A read before the stored tick sees
 *  the stored bar. */
export function needLevel(needs: SettlerNeedsView, need: NeedKind, drainedThrough: number): Fixed {
  const stored = needs[need];
  if (drainedThrough <= needs.asOf || !drains(needs.drain, need)) return stored;
  const risen = fx.add(stored, riseBetween(needs, need, needs.asOf, drainedThrough));
  return fx.min(risen, ONE);
}

/** The food bar's loss to time between the stored bar and `drainedThrough`: what no write has counted into
 *  the hunger statistics yet. */
export function uncountedHunger(needs: SettlerNeedsView, drainedThrough: number): Fixed {
  return fx.sub(needLevel(needs, 'hunger', drainedThrough), needs.hunger);
}

/** What the relief running on `needs` kept off the food bar's loss to time over the passes after `from`
 *  through `to`, short of an empty bar; `needs` must be stored as of `from`. */
export function reliefSpares(needs: SettlerNeedsView, from: number, to: number): Fixed {
  const until = needs.reliefUntil;
  if (until === undefined || until <= from || to <= from || !drains(needs.drain, 'hunger')) return ZERO;
  const through = Math.min(to, until);
  const pct = drainPctOf(needs);
  const eased = easedPctFor(needs, 'hunger');
  const per = perOf('hunger');
  const own = fx.sub(riseThrough(through, pct, per), riseThrough(from, pct, per));
  const spared = fx.sub(own, fx.sub(riseThrough(through, eased, per), riseThrough(from, eased, per)));
  return fx.min(spared, fx.sub(ONE, needLevel(needs, 'hunger', to)));
}

/** All four bars at `drainedThrough`, for a reader that shows them together. */
export function needLevels(needs: SettlerNeedsView, drainedThrough: number): NeedLevels {
  return {
    hunger: needLevel(needs, 'hunger', drainedThrough),
    fatigue: needLevel(needs, 'fatigue', drainedThrough),
    piety: needs.piety,
    enjoyment: needLevel(needs, 'enjoyment', drainedThrough),
  };
}

/** Store the bars as they stand at `drainedThrough` in a component already acquired for writing. */
function rebaseNeeds(s: SettlerNeedsState, drainedThrough: number): void {
  if (drainedThrough <= s.asOf) return;
  s.hunger = needLevel(s, 'hunger', drainedThrough);
  s.fatigue = needLevel(s, 'fatigue', drainedThrough);
  s.enjoyment = needLevel(s, 'enjoyment', drainedThrough);
  s.asOf = drainedThrough;
  if (s.reliefUntil !== undefined && s.reliefUntil <= drainedThrough) {
    s.reliefPct = undefined;
    s.reliefUntil = undefined;
    s.reliefGood = undefined;
  }
}

/** Acquire `e`'s bars for writing, stored as they stand at `drainedThrough` and with the steps walked paid
 *  for, so a field read or written through the result is the current bar. */
export function mutNeeds(world: World, e: Entity, drainedThrough: number): SettlerNeedsState {
  const s = world.mut(e, SettlerNeeds);
  // Before the time since the bars were stored: that drain may pin a bar whose walker is owed part of it.
  payWalkToll(world, e, s, drainedThrough);
  countHungerOverTime(world, e, s, drainedThrough);
  rebaseNeeds(s, drainedThrough);
  return s;
}

const FULL_PCT = 100;
const WALKING_BARS = ['hunger', 'fatigue'] as const;

/**
 * Take what `e`'s steps gathered off its stored bars `s`, at the owner, class, rate and relief they were
 * stored under, as each of those changes through {@link mutNeeds}. The steps count as the last ticks through
 * `drainedThrough`, a leg still under way as the ones after it (approximation, one payment long). A walker
 * who keeps less than the whole is charged that percent of the legs' rise and given back the rest of what
 * the drain over time takes from each bar in those ticks, so the lazy drain keeps no walking state. Our rule.
 */
function payWalkToll(world: World, e: Entity, s: SettlerNeedsState, drainedThrough: number): void {
  const owed = world.tryGet(e, WalkToll);
  if (owed === undefined || !owesSteps(owed)) return;
  const { ticks, barefootUnits, keptPct } = owed;
  const toll = world.mutUnseen(e, WalkToll);
  toll.ticks = 0;
  toll.barefootUnits = 0;
  const owner = ownerOf(world, e);
  const from = Math.max(s.asOf, drainedThrough - ticks);
  const sparedPct = Math.max(0, FULL_PCT - keptPct);
  const uneased = pctOf(walkLegRise(drainPctOf(s), 0, ticks), keptPct);
  const easedTicks = Math.min(ticks, Math.max(0, (s.reliefUntil ?? from) - from));
  let rise = uneased;
  if (easedTicks > 0) {
    const eased = walkLegRise(drainPctOf(s), s.reliefPct ?? 0, easedTicks);
    rise = pctOf(fx.add(eased, walkLegRise(drainPctOf(s), 0, ticks - easedTicks)), keptPct);
    if (s.reliefGood !== undefined) {
      // Of the drain over time given back below, the relief spares only the kept percent.
      const givenBack = pctOf(reliefSpares(s, from, from + ticks), sparedPct);
      recordEnergyAid(world, owner, s.reliefGood, 0, fx.sub(fx.sub(uneased, rise), givenBack));
    }
  }
  for (const bar of WALKING_BARS) {
    const spared = sparedPct === 0 ? ZERO : pctOf(drainOver(s, bar, from, ticks), sparedPct);
    const before = s[bar];
    s[bar] = clampNeed(fx.sub(fx.add(before, rise), spared));
    if (bar !== 'hunger') continue;
    s.hunger = applyNeedUnits(s.hunger, -barefootUnits);
    // The spared part is taken off the time that takes it, so each cause keeps its own.
    recordHunger(world, owner, s.drain, 'walking', fx.add(fx.sub(s.hunger, before), spared));
    recordHunger(world, owner, s.drain, 'time', fx.sub(ZERO, spared));
  }
}

/** Whether steps no bar has paid for yet stand in `toll`. */
export function owesSteps(toll: { readonly ticks: number; readonly barefootUnits: number }): boolean {
  return toll.ticks > 0 || toll.barefootUnits > 0;
}

/** `value` at `pct` percent, truncated. */
function pctOf(value: Fixed, pct: number): Fixed {
  return pct === FULL_PCT ? value : fx.div(fx.mulInt(value, pct), fx.fromInt(FULL_PCT));
}

/** Count into the statistics what the time since `e`'s bars were stored took off its food bar, and what a
 *  relief kept of it. */
function countHungerOverTime(world: World, e: Entity, needs: SettlerNeedsView, drainedThrough: number): void {
  const owner = ownerOf(world, e);
  recordHunger(world, owner, needs.drain, 'time', uncountedHunger(needs, drainedThrough));
  if (needs.reliefGood !== undefined) {
    recordEnergyAid(world, owner, needs.reliefGood, 0, reliefSpares(needs, needs.asOf, drainedThrough));
  }
}

/** Start, or start afresh, a relief of `pct` percent on `e`'s hunger and fatigue covering the `ticks`
 *  ticks after `drainedThrough`; the statistics count what it spares under `goodType`. */
export function startDrainRelief(
  world: World,
  e: Entity,
  drainedThrough: number,
  relief: { readonly pct: number; readonly ticks: number },
  goodType?: number,
): void {
  const s = mutNeeds(world, e, drainedThrough);
  s.reliefPct = relief.pct;
  s.reliefUntil = drainedThrough + relief.ticks;
  s.reliefGood = goodType;
}

/** Whether the drain pass of `tick` raises one of the bars onto a {@link NEED_BAND_THRESHOLDS} level. */
export function drainReachesBand(needs: SettlerNeedsView, tick: number): boolean {
  if (tick <= needs.asOf) return false;
  for (let i = 0; i < DRAINED_BARS.length; i++) {
    const bar = DRAINED_BARS[i] as NeedKind;
    if (drains(needs.drain, bar) && passReachesBand(needs, bar, tick)) return true;
  }
  return false;
}

function passReachesBand(needs: SettlerNeedsView, need: NeedKind, tick: number): boolean {
  return risesOntoBand(
    needs[need],
    riseBetween(needs, need, needs.asOf, tick - 1),
    riseBetween(needs, need, tick - 1, tick),
  );
}

/** The tick of the first drain pass at or after `fromTick` that raises one of the bars onto a band
 *  threshold, the next tick {@link drainReachesBand} holds; infinite when no draining bar is short of ONE. */
export function nextBandTick(needs: SettlerNeedsView, fromTick: number): number {
  const before = Math.max(needs.asOf, fromTick - 1);
  let tick = Number.POSITIVE_INFINITY;
  for (let i = 0; i < DRAINED_BARS.length; i++) {
    const bar = DRAINED_BARS[i] as NeedKind;
    if (drains(needs.drain, bar)) tick = Math.min(tick, bandTick(needs, bar, before));
  }
  return tick;
}

/** The tick whose pass raises `needs`' bar of `need` onto the lowest threshold above where the passes
 *  through `before` leave it: under a relief still running, the crossing at the eased rate when it falls
 *  inside the relief, else the crossing at the bar's own rate from where the relief leaves it. */
function bandTick(needs: SettlerNeedsView, need: NeedKind, before: number): number {
  const from = fx.add(needs[need], riseBetween(needs, need, needs.asOf, before));
  let target = Number.POSITIVE_INFINITY;
  for (const threshold of NEED_BAND_THRESHOLDS) {
    if (threshold > from && threshold < target) target = threshold;
  }
  if (target === Number.POSITIVE_INFINITY) return target;
  const pct = ownPctOf(needs, need);
  const per = perOf(need);
  const until = easedUntilFor(needs, need);
  if (until === undefined || until <= before) return crossingTick(from, before, target, pct, per);
  const eased = easedPctFor(needs, need);
  const tick = crossingTick(from, before, target, eased, per);
  if (tick <= until) return tick;
  const atUntil = fx.add(from, fx.sub(riseThrough(until, eased, per), riseThrough(before, eased, per)));
  return crossingTick(atUntil, until, target, pct, per);
}

/** The first tick after `at` whose pass raises a bar standing at `level` once the pass of `at` has run
 *  onto `target`, at `pct` parts in `per` of the standard rate; infinite at a rate of nothing. */
function crossingTick(level: Fixed, at: number, target: number, pct: number, per: number): number {
  if (pct <= 0) return Number.POSITIVE_INFINITY;
  // The rise through the crossing tick, counted from tick zero; the guess is corrected against the
  // forward rise itself, so the crossing tick and {@link drainReachesBand} never disagree.
  const wanted = riseThrough(at, pct, per) + (target - level);
  let tick = Math.max(at + 1, Math.ceil((wanted * per) / (DRAIN_RISE * pct)));
  while (riseThrough(tick, pct, per) < wanted) tick++;
  while (tick - 1 > at && riseThrough(tick - 1, pct, per) >= wanted) tick--;
  return tick;
}

/** Whether a pass adding `step` raises a bar stored at `stored`, already risen by `risenBefore`, onto a
 *  band threshold. Every threshold is at most ONE, so the unclamped rise compares the same as the
 *  clamped. */
function risesOntoBand(stored: Fixed, risenBefore: Fixed, step: Fixed): boolean {
  const from = fx.add(stored, risenBefore);
  if (from >= ONE) return false;
  const to = fx.add(from, step);
  for (const threshold of NEED_BAND_THRESHOLDS) {
    if (from < threshold && to >= threshold) return true;
  }
  return false;
}
