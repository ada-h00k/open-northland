import {
  type NeedDrain,
  type NeedKind,
  type NeedLevels,
  SettlerNeeds,
  type SettlerNeedsState,
  type SettlerNeedsView,
  STANDARD_RULE_PCT,
} from '../../../components/index.js';
import { type Fixed, fx, ONE, ULP, ZERO } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import {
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
 * predicate, may compare the stored bar against these.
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
    case 'fatigue':
      return drainsBody(drain);
  }
}

/** Whether `drain` raises hunger and fatigue. */
function drainsBody(drain: NeedDrain): boolean {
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

/** The deficit the drain adds from tick zero through the pass of `tick` at `pct` percent of the
 *  standard rate. */
function riseThrough(tick: number, pct: number): Fixed {
  return fx.div(fx.mulInt(DRAIN_RISE, tick * pct), fx.fromInt(STANDARD_RULE_PCT));
}

/** The percent of the standard drain hunger and fatigue rise at under `needs`' relief, truncated. */
function relievedPctOf(needs: SettlerNeedsView, reliefPct: number): number {
  return easedPct(drainPctOf(needs), reliefPct);
}

/** `pct` eased by a relief of `reliefPct`, truncated. */
function easedPct(pct: number, reliefPct: number): number {
  return Math.trunc((pct * (STANDARD_RULE_PCT - reliefPct)) / STANDARD_RULE_PCT);
}

/** The last tick whose drain pass `needs`' relief slows for `need`, or undefined: hunger and fatigue
 *  alone are relieved. */
function reliefUntilFor(needs: SettlerNeedsView, need: NeedKind): number | undefined {
  return need === 'hunger' || need === 'fatigue' ? needs.reliefUntil : undefined;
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

/** The drain passes the relief covering `tick` still eases, that tick's included; 0 when none does. */
export function drainReliefTicksLeft(needs: SettlerNeedsView, tick: number): number {
  return needs.reliefUntil === undefined || tick > needs.reliefUntil ? 0 : needs.reliefUntil - tick + 1;
}

/**
 * The deficit the drain passes after tick `from` through tick `to` add to `needs`' bar of `need`: the
 * passes a relief covers at its eased rate, the rest at the bar's own. Each rate's rise is measured from
 * tick zero, so the sum splits at any tick like a single rate's.
 */
function riseBetween(needs: SettlerNeedsView, need: NeedKind, from: number, to: number): Fixed {
  const pct = drainPctOf(needs);
  const until = reliefUntilFor(needs, need);
  if (until === undefined || until <= from) return fx.sub(riseThrough(to, pct), riseThrough(from, pct));
  const relieved = relievedPctOf(needs, needs.reliefPct ?? 0);
  const split = Math.min(to, until);
  return fx.add(
    fx.sub(riseThrough(split, relieved), riseThrough(from, relieved)),
    fx.sub(riseThrough(to, pct), riseThrough(split, pct)),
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
  }
}

/** Acquire `e`'s bars for writing, stored as they stand at `drainedThrough`, so a field read or written
 *  through the result is the current bar. */
export function mutNeeds(world: World, e: Entity, drainedThrough: number): SettlerNeedsState {
  const s = world.mut(e, SettlerNeeds);
  rebaseNeeds(s, drainedThrough);
  return s;
}

/** Start, or start afresh, a relief of `pct` percent on `e`'s hunger and fatigue, covering the `ticks`
 *  ticks after `drainedThrough`. */
export function startDrainRelief(
  world: World,
  e: Entity,
  drainedThrough: number,
  relief: { readonly pct: number; readonly ticks: number },
): void {
  const s = mutNeeds(world, e, drainedThrough);
  s.reliefPct = relief.pct;
  s.reliefUntil = drainedThrough + relief.ticks;
}

/** Whether the drain pass of `tick` raises one of the bars onto a {@link NEED_BAND_THRESHOLDS} level. */
export function drainReachesBand(needs: SettlerNeedsView, tick: number): boolean {
  if (tick <= needs.asOf) return false;
  return (
    (drainsBody(needs.drain) &&
      (passReachesBand(needs, 'hunger', tick) || passReachesBand(needs, 'fatigue', tick))) ||
    (drainsCompany(needs.drain) && passReachesBand(needs, 'enjoyment', tick))
  );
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
  if (drainsBody(needs.drain)) {
    tick = Math.min(bandTick(needs, 'hunger', before), bandTick(needs, 'fatigue', before));
  }
  if (drainsCompany(needs.drain)) tick = Math.min(tick, bandTick(needs, 'enjoyment', before));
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
  const pct = drainPctOf(needs);
  const until = reliefUntilFor(needs, need);
  if (until === undefined || until <= before) return crossingTick(from, before, target, pct);
  const relieved = relievedPctOf(needs, needs.reliefPct ?? 0);
  const tick = crossingTick(from, before, target, relieved);
  if (tick <= until) return tick;
  const atUntil = fx.add(from, fx.sub(riseThrough(until, relieved), riseThrough(before, relieved)));
  return crossingTick(atUntil, until, target, pct);
}

/** The first tick after `at` whose pass raises a bar standing at `level` once the pass of `at` has run
 *  onto `target`, at `pct` percent of the standard rate; infinite at a rate of nothing. */
function crossingTick(level: Fixed, at: number, target: number, pct: number): number {
  if (pct <= 0) return Number.POSITIVE_INFINITY;
  // The rise through the crossing tick, counted from tick zero; the guess is corrected against the
  // forward rise itself, so the crossing tick and {@link drainReachesBand} never disagree.
  const wanted = riseThrough(at, pct) + (target - level);
  let tick = Math.max(at + 1, Math.ceil((wanted * STANDARD_RULE_PCT) / (DRAIN_RISE * pct)));
  while (riseThrough(tick, pct) < wanted) tick++;
  while (tick - 1 > at && riseThrough(tick - 1, pct) >= wanted) tick--;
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
