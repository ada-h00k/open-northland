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
import {
  clampNeed,
  type DrainedBar,
  NEED_CRITICAL_THRESHOLD,
  NEED_DRAIN_PCT_PER_MINUTE,
  NEED_DRIVE_THRESHOLD,
  NEED_SATED_THRESHOLD,
} from '../../../components/need-scale.js';
import { type Fixed, fx, ONE, ULP, ZERO } from '../../../core/fixed.js';
import { TICKS_PER_MINUTE } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';

// A draining bar is stored as its level at `asOf` and derived on read: through tick t it reads
// min(ONE, level + rise(t) - rise(asOf)), where rise(t) is the drain from tick zero through t at the
// bar's rate, truncated once. Measured from tick zero, a rise split at any tick sums to the rise across
// it, so a rebase neither loses nor gains a fraction of a pass. The rate is the bar's own by the minute at
// the host's needs rate match rule, which the original does not have.
//
// Every read and write names the tick the drain has run through: `ctx.tick` in a system after the needs
// pass, `ctx.tick - 1` in one before it (the command system), the snapshot's tick outside the sim.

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

function drains(drain: NeedDrain, need: NeedKind): need is DrainedBar {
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
const DRAINED_BARS: readonly DrainedBar[] = ['hunger', 'fatigue', 'enjoyment'];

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

const FULL_PCT = 100;
/** A drain counted in ticks, percent of a bar a minute and percent of the standard rate, multiplied, takes
 *  one bar for each of these. */
const DRAIN_PARTS_PER_BAR = TICKS_PER_MINUTE * FULL_PCT * STANDARD_RULE_PCT;

/** `parts` in `per` of a full bar, truncated once. */
function barShare(parts: number, per: number): Fixed {
  return fx.mulDiv(ONE, fx.mulInt(ULP, parts), fx.mulInt(ULP, per));
}

/** The deficit a drain of `rate` adds from tick zero through the pass of `tick`: a bar's percent a minute
 *  times the percent of the standard rate it runs at. */
export function riseThrough(tick: number, rate: number): Fixed {
  return barShare(tick * rate, DRAIN_PARTS_PER_BAR);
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
function easedUntilFor(needs: SettlerNeedsView, need: DrainedBar): number | undefined {
  return need === 'enjoyment' ? needs.companyHeldThrough : needs.reliefUntil;
}

/** The {@link riseThrough} rate of `needs`' bar of `need` with nothing easing it. */
function ownRateOf(needs: SettlerNeedsView, need: DrainedBar): number {
  return NEED_DRAIN_PCT_PER_MINUTE[need] * drainPctOf(needs);
}

/** The {@link riseThrough} rate of `needs`' bar of `need` through {@link easedUntilFor}: the relieved rate
 *  for hunger and fatigue, nothing for a held company bar. */
function easedRateOf(needs: SettlerNeedsView, need: DrainedBar): number {
  return need === 'enjoyment'
    ? 0
    : NEED_DRAIN_PCT_PER_MINUTE[need] * relievedPctOf(needs, needs.reliefPct ?? 0);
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

const TENTHS_PER_BAR = 10 * FULL_PCT;

/** The deficit a toll of `owed` adds to hunger ({@link WalkToll}). */
export function walkTollRise(owed: number): Fixed {
  return barShare(owed, TICKS_PER_MINUTE * TENTHS_PER_BAR * STANDARD_RULE_PCT);
}

/** The percent of the standard drain hunger and fatigue rise at in the pass of `tick`. */
export function bodyDrainPctAt(needs: SettlerNeedsView, tick: number): number {
  return relievedPctOf(needs, drainReliefPctAt(needs, tick));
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
function riseBetween(needs: SettlerNeedsView, need: DrainedBar, from: number, to: number): Fixed {
  const rate = ownRateOf(needs, need);
  const until = easedUntilFor(needs, need);
  if (until === undefined || until <= from) {
    return fx.sub(riseThrough(to, rate), riseThrough(from, rate));
  }
  const eased = easedRateOf(needs, need);
  const split = Math.min(to, until);
  return fx.add(
    fx.sub(riseThrough(split, eased), riseThrough(from, eased)),
    fx.sub(riseThrough(to, rate), riseThrough(split, rate)),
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

/** Whether hunger or fatigue stands at or past `level`. */
export function bodyNeedAtOrPast(needs: SettlerNeedsView, level: Fixed, drainedThrough: number): boolean {
  return (
    needLevel(needs, 'hunger', drainedThrough) >= level ||
    needLevel(needs, 'fatigue', drainedThrough) >= level
  );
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
  const rate = ownRateOf(needs, 'hunger');
  const eased = easedRateOf(needs, 'hunger');
  const own = fx.sub(riseThrough(through, rate), riseThrough(from, rate));
  const spared = fx.sub(own, fx.sub(riseThrough(through, eased), riseThrough(from, eased)));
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
  payWalkToll(world, e, s);
  countHungerOverTime(world, e, s, drainedThrough);
  rebaseNeeds(s, drainedThrough);
  return s;
}

/** Take what `e`'s steps gathered off the food of its stored bars `s`, at the owner and class they were
 *  stored under, as either changes through {@link mutNeeds}. What a relief kept of the steps is not counted
 *  into the statistics (approximation). */
function payWalkToll(world: World, e: Entity, s: SettlerNeedsState): void {
  const owed = world.tryGet(e, WalkToll)?.owed ?? 0;
  if (owed === 0) return;
  world.mutUnseen(e, WalkToll).owed = 0;
  const before = s.hunger;
  s.hunger = clampNeed(fx.add(before, walkTollRise(owed)));
  recordHunger(world, ownerOf(world, e), s.drain, 'walking', fx.sub(s.hunger, before));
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
    const bar = DRAINED_BARS[i] as DrainedBar;
    if (drains(needs.drain, bar) && passReachesBand(needs, bar, tick)) return true;
  }
  return false;
}

function passReachesBand(needs: SettlerNeedsView, need: DrainedBar, tick: number): boolean {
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
    const bar = DRAINED_BARS[i] as DrainedBar;
    if (drains(needs.drain, bar)) tick = Math.min(tick, bandTick(needs, bar, before));
  }
  return tick;
}

/** The tick whose pass raises `needs`' bar of `need` onto the lowest threshold above where the passes
 *  through `before` leave it: under a relief still running, the crossing at the eased rate when it falls
 *  inside the relief, else the crossing at the bar's own rate from where the relief leaves it. */
function bandTick(needs: SettlerNeedsView, need: DrainedBar, before: number): number {
  const from = fx.add(needs[need], riseBetween(needs, need, needs.asOf, before));
  let target = Number.POSITIVE_INFINITY;
  for (const threshold of NEED_BAND_THRESHOLDS) {
    if (threshold > from && threshold < target) target = threshold;
  }
  if (target === Number.POSITIVE_INFINITY) return target;
  const rate = ownRateOf(needs, need);
  const until = easedUntilFor(needs, need);
  if (until === undefined || until <= before) return crossingTick(from, before, target, rate);
  const eased = easedRateOf(needs, need);
  const tick = crossingTick(from, before, target, eased);
  if (tick <= until) return tick;
  const atUntil = fx.add(from, fx.sub(riseThrough(until, eased), riseThrough(before, eased)));
  return crossingTick(atUntil, until, target, rate);
}

/** The first tick after `at` whose pass raises a bar standing at `level` once the pass of `at` has run
 *  onto `target`, at the {@link riseThrough} `rate`; infinite at a rate of nothing. */
function crossingTick(level: Fixed, at: number, target: number, rate: number): number {
  if (rate <= 0) return Number.POSITIVE_INFINITY;
  // The rise through the crossing tick, counted from tick zero; the guess is corrected against the
  // forward rise itself, so the crossing tick and {@link drainReachesBand} never disagree.
  const wanted = riseThrough(at, rate) + (target - level);
  let tick = Math.max(at + 1, Math.ceil((wanted * DRAIN_PARTS_PER_BAR) / (ONE * rate)));
  while (riseThrough(tick, rate) < wanted) tick++;
  while (tick - 1 > at && riseThrough(tick - 1, rate) >= wanted) tick--;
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
