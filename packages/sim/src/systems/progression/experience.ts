import {
  CATAPULT_FIGHT_TRACK,
  type ContentSet,
  DEFAULT_BASE_REPEAT_COUNTER,
  DEFENCE_TRACK,
  FIGHT_EXPERIENCE_FULL,
  type HumanJobExperienceType,
  MISSION_BEHAVIOUR,
  PERSONAL_FIGHT_TRACK,
} from '@open-northland/data';
import {
  AnimalForm,
  hasMissionBehaviour,
  isWildlife,
  noteSettlerProgress,
  Settler,
  SettlerProgress,
  type SettlerProgressState,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import {
  carriedExperienceRaise,
  raisedExperience,
  spendExperienceRaise,
} from '../equipment/experience-raise.js';
import { WEAPON_MAIN_TYPE } from '../readviews/combat.js';
import {
  declaresNoTrades,
  fightExperiencePctOf,
  isHeroJob,
  isTraderJob,
  livestockTribeOfGood,
  personJobOf,
} from '../readviews/index.js';
import { recordSkillEarned } from '../statistics/experience.js';
import { isCarrierJob, type WorkplaceOperators } from '../stores/index.js';
import { readsMostOn } from './bonus.js';
import { practiceGainPct } from './practice.js';

/** Full fight experience, in points: a map's bounds read it as well. */
export { FIGHT_EXPERIENCE_FULL };

/**
 * The `(job, good)` experience track a work on `goodType` trains and reads, or `undefined` when none
 * matches. A good-specific track (the collector's per-material ones) must match both ids and is preferred
 * over the job's general track, which matches the job whatever the good.
 */
export function trackFor(
  ctx: SystemContext,
  jobType: number,
  goodType: number,
): HumanJobExperienceType | undefined {
  let general: HumanJobExperienceType | undefined;
  for (const t of ctx.content.jobExperience) {
    if (t.jobType !== jobType) continue;
    if (t.goodTypes.includes(goodType)) return t;
    if (t.goodTypes.length === 0 && general === undefined) general = t;
  }
  return general;
}

/**
 * A novice's strokes per unit for this `(job, good)` pairing: the track's `baserepeatcounter`, the base
 * that `unitStrokeHundredths` cuts down by experience and tool. A pairing no track covers costs the record
 * default, as in the original. Never below one stroke.
 */
export function workRepeatsFor(ctx: SystemContext, jobType: number | null, goodType: number): number {
  if (jobType === null) return DEFAULT_BASE_REPEAT_COUNTER;
  return Math.max(1, trackFor(ctx, jobType, goodType)?.baseRepeatCounter ?? DEFAULT_BASE_REPEAT_COUNTER);
}

/** Raw XP of one whole work, a factor-100 track's. */
export const EXPERIENCE_XP_PER_WORK = 100;
/** Whole works at which the experience curve first reads its most. */
export const EXPERIENCE_MASTERY_WORKS = 100;
/** The raw XP at which the experience curve first reads its most. */
export const EXPERIENCE_MASTERY_XP = EXPERIENCE_MASTERY_WORKS * EXPERIENCE_XP_PER_WORK;

/** The cap on any track's count of works, in repeats; the saved value is the repeat count times the track's
 *  factor. */
export const MAX_EXPERIENCE_REPEATS = 10_000;

const PERCENT = 100;

/**
 * How much of a whole work one work is worth on the skill counter, `numerator / denominator`. Our rule: a
 * ware teaches by its ingredients ({@link craftWorkShare}) and work in strokes by its time; the experience
 * counter the unlocks read still counts the work whole.
 */
export interface WorkShare {
  readonly numerator: number;
  readonly denominator: number;
}

/** A work that teaches its whole. */
export const WHOLE_WORK: WorkShare = { numerator: 1, denominator: 1 };

/**
 * Ticks of work each carried unit counts for where work teaches by its time: a gathered unit or a catch
 * brought home, material brought to a wall, a road or a vehicle. Our rule, an approximation measured on real content: a lone operator fetches a unit from a
 * store 8 to 16 cells away in 280 to 410 ticks, and with the house's carrier about 150 to 250.
 */
export const CARRIED_UNIT_WORK_TICKS = 300;

/** The craft ticks of an ordinary ware: the common 200-tick produce clip. */
const STANDARD_CRAFT_TICKS = 200;
/** The units an ordinary ware makes its crew carry: one input in and the product out. */
const STANDARD_CARRIED_UNITS = 2;

/** The ticks behind an ordinary ware, which a swing at a vehicle is measured against. Our rule. */
export const STANDARD_WORK_TICKS = STANDARD_CRAFT_TICKS + STANDARD_CARRIED_UNITS * CARRIED_UNIT_WORK_TICKS;

/** What a workshop batch teaches, in tenths of a work: a whole one for the piece, more for each input unit past
 *  the first, and little for one a well or a hive fills by itself. Owner's ruling. */
export const PIECE_LESSON_TENTHS = 10;
export const FURTHER_INPUT_LESSON_TENTHS = 5;
export const SELF_FILLED_INPUT_LESSON_TENTHS = 2;
const LESSON_TENTHS = 10;

/** A workshop batch's share of a work, by the units it consumes: `inputs` somebody made or gathered and
 *  `selfFilled` from a house that fills its own shelf. */
export function craftWorkShare(inputs: number, selfFilled: number): WorkShare {
  return {
    numerator:
      PIECE_LESSON_TENTHS +
      Math.max(0, inputs - 1) * FURTHER_INPUT_LESSON_TENTHS +
      selfFilled * SELF_FILLED_INPUT_LESSON_TENTHS,
    denominator: LESSON_TENTHS,
  };
}

/** The work behind a unit worked off a node or out of the water. */
export interface StrokedUnit {
  /** The strokes it took, and those it takes a bare-handed novice. */
  readonly strokes: number;
  readonly baseStrokes: number;
  readonly strokeTicks: number;
  /** The ticks no skill shortens: carrying it home ({@link CARRIED_UNIT_WORK_TICKS} a unit) and the like. */
  readonly restTicks: number;
}

/** The share of a novice's unit that a unit teaches, by the ticks behind each: a worker whose skill or tool
 *  saves strokes learns no faster and no slower per minute. Our rule. */
export function strokeWorkShare({ strokes, baseStrokes, strokeTicks, restTicks }: StrokedUnit): WorkShare {
  return {
    numerator: strokes * strokeTicks + restTicks,
    denominator: Math.max(1, Math.max(1, baseStrokes) * strokeTicks + restTicks),
  };
}

/** Grant `settler` a work of `units` on `goodType`. `raiseHelps` tells whether a raise he carries at full experience
 *  helps the work as a tool would, and so wears by it ({@link trainRaised}). */
export function grantWorkExperience(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  goodType: number,
  units: number,
  share: WorkShare = WHOLE_WORK,
  raiseHelps = true,
): void {
  if (units <= 0) return;
  const job = personJobOf(world, ctx.content, settler);
  if (job === null) return;
  const track = trackFor(ctx, job, goodType);
  if (track !== undefined) accrueWork(world, ctx, settler, track, units, share, raiseHelps);
}

/** One work's `units` repeats on its `track` and their `share` of skill, both at the percent a carried raise
 *  gives (the parchment's {@link carriedExperienceRaise}). The school's practice adds to the skill alone: an
 *  unlock counts the goods made. Owner's ruling. */
function accrueWork(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  track: HumanJobExperienceType,
  units: number,
  share: WorkShare,
  raiseHelps: boolean,
): void {
  const pct = carriedExperienceRaise(world, ctx.content, settler)?.pct ?? PERCENT;
  accrueTrack(world, settler, track, units, pct);
  trainRaised(world, ctx, settler, track, sharedXp(track.experienceFactor * units, share), raiseHelps);
}

/**
 * Train the skill on `track` by `worked` raw XP at the percent the school's practice and a carried raise give
 * together; the raise wears by the skill it added. Once the settler reads the most he can, where the raise is a
 * tool instead (`raisedToolPct`), a work it helps (`raiseHelps`) wears it by the skill it would add below that.
 */
function trainRaised(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  track: HumanJobExperienceType,
  worked: number,
  raiseHelps: boolean,
): void {
  const raise = carriedExperienceRaise(world, ctx.content, settler);
  const adds = raise === undefined ? 0 : raisedExperience(worked, raise.pct) - worked;
  if (!readsMostOn(world, ctx, settler, track.jobType, track)) {
    const raised = teachSkill(world, ctx, settler, track, worked, adds);
    if (raise !== undefined) spendExperienceRaise(world, settler, raise, raised);
  } else if (raise !== undefined && raiseHelps && raise.fullBonusPct > 0) {
    spendExperienceRaise(world, settler, raise, adds);
  }
}

function skillOn(world: World, settler: Entity, track: HumanJobExperienceType): number {
  return world.get(settler, SettlerProgress).skill?.get(track.typeId) ?? 0;
}

/** Train the skill on `track` by `worked` raw XP, what the school's practice makes of it and the `raise` a carried
 *  good adds; returns what the raise really added. */
function teachSkill(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  track: HumanJobExperienceType,
  worked: number,
  raise: number,
): number {
  const practice = raisedExperience(worked, practiceGainPct(world, settler, track.jobType));
  const learned = accrueSkill(world, settler, track, worked + practice + raise);
  // Under a full track the cap cuts the raise first, then the practice.
  const byWork = Math.min(learned, worked);
  const practised = Math.min(learned - byWork, practice);
  const raised = learned - byWork - practised;
  recordSkillEarned(world, ctx, settler, track, { worked: byWork, practised, raised });
  return raised;
}

function sharedXp(xp: number, share: WorkShare): number {
  return Math.trunc((xp * share.numerator) / share.denominator);
}

/**
 * A part of a work, on the general track of `settler`'s trade: a stroke of a ware that takes many, a stretch
 * of a scout's walk. It teaches its `share` of skill, while the unlocks count it as a work, which no carried
 * raise adds to, or a single ware would open what takes many. `raiseHelps` as in {@link grantWorkExperience}.
 */
export function grantPartialWork(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  share: WorkShare,
  raiseHelps = false,
): void {
  const job = personJobOf(world, ctx.content, settler);
  const track = job === null ? undefined : generalTrackFor(ctx, job);
  if (track === undefined) return;
  accrueTrack(world, settler, track, 1, PERCENT);
  trainRaised(world, ctx, settler, track, sharedXp(track.experienceFactor, share), raiseHelps);
}

/** Add `amount` raw XP to the skill on `track`, up to full experience: past it a work teaches nothing. A script
 *  that bars the unit from getting better bars this too. Returns what the skill gained. */
function accrueSkill(world: World, settler: Entity, track: HumanJobExperienceType, amount: number): number {
  if (amount <= 0 || hasMissionBehaviour(world, settler, MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE)) return 0;
  const held = skillOn(world, settler, track);
  if (held >= EXPERIENCE_MASTERY_XP) return 0;
  const next = Math.min(EXPERIENCE_MASTERY_XP, held + amount);
  const progress = world.mut(settler, SettlerProgress);
  progress.skill ??= new Map();
  progress.skill.set(track.typeId, next);
  noteSettlerProgress(world, settler);
  return next - held;
}

/** A script may bar a unit from ever getting better at its trade (`MISSIONS.md`, behaviour bit 11). Returns
 *  what the counter gained, 0 for a barred or capped one. */
function accrueExperience(
  world: World,
  settler: Entity,
  trackId: number,
  amount: number,
  limit: number,
): number {
  if (hasMissionBehaviour(world, settler, MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE)) return 0;
  if (amount <= 0) return 0; // a zero-rate track must not plant a hash-visible bucket with no meaning
  const held = world.get(settler, SettlerProgress).experience.get(trackId) ?? 0;
  const next = Math.min(limit, held + amount);
  if (next === held) return 0; // a capped track
  world.mut(settler, SettlerProgress).experience.set(trackId, next);
  noteSettlerProgress(world, settler);
  return next - held;
}

/** `units` repeats on a content track at `pct` percent, truncating, in the track's factor-scaled encoding
 *  and under its cap; returns what it gained. */
function accrueTrack(
  world: World,
  settler: Entity,
  track: HumanJobExperienceType,
  units: number,
  pct: number,
): number {
  return accrueExperience(
    world,
    settler,
    track.typeId,
    raisedExperience(track.experienceFactor * units, pct),
    track.experienceFactor * MAX_EXPERIENCE_REPEATS,
  );
}

/**
 * A placed settler's starting experience as a `spawnSettler` payload: each `(track, repeats)` line in the
 * factor-scaled encoding, a repeated track summed under its cap. A track content lacks counts raw, as the
 * `needfor*` readers count it. A line on the personal fight counter counts its points, all such lines
 * summed under {@link FIGHT_EXPERIENCE_FULL}.
 * Original behavior: a map's `setexpierence` is skipped for a hero, counts in `needfor*` units and adds
 * to the same per-track counter whether or not a track record exists.
 */
export function startingExperience(
  content: ContentSet,
  jobType: number,
  lines: readonly { readonly track: number; readonly amount: number }[],
): [number, number][] {
  if (isHeroJob(content, jobType)) return [];
  const xp = new Map<number, number>();
  for (const { track, amount } of lines) {
    if (amount <= 0) continue;
    const personal = track === FIGHT_EXPERIENCE_TYPE.PERSONAL;
    const factor = personal
      ? FIGHT_EXPERIENCE_UNITS_PER_POINT
      : (contentIndex(content).jobExperience.get(track)?.experienceFactor ?? RAW_EXPERIENCE_FACTOR);
    const cap = personal ? FIGHT_EXPERIENCE_FULL_UNITS : factor * MAX_EXPERIENCE_REPEATS;
    xp.set(track, Math.min(cap, (xp.get(track) ?? 0) + factor * amount));
  }
  return [...xp].filter(([, amount]) => amount > 0);
}

/**
 * The progress of a settler placed with `experience` pairs ({@link startingExperience}): the experience
 * as given, and the same raw XP as skill on every track content describes, each repeat worth one
 * whole work, up to full experience.
 */
export function startingProgress(
  content: ContentSet,
  experience: readonly (readonly [number, number])[],
): SettlerProgressState {
  const tracks = contentIndex(content).jobExperience;
  const skill = new Map(
    experience
      .filter(([track]) => tracks.has(track))
      .map(([track, xp]) => [track, Math.min(EXPERIENCE_MASTERY_XP, xp)] as const),
  );
  return { experience: new Map(experience), ...(skill.size > 0 ? { skill } : {}) };
}

/** The factor of a track no record describes: one raw point per counted action. */
const RAW_EXPERIENCE_FACTOR = 1;

/** A job's general (no-good) experience track, or `undefined` when the job trains none; unlike
 *  {@link trackFor} it never resolves a good-specific track. */
export function generalTrackFor(ctx: ContentContext, jobType: number): HumanJobExperienceType | undefined {
  return ctx.content.jobExperience.find((t) => t.jobType === jobType && t.goodTypes.length === 0);
}

/** One repeat on the general track of `jobType`, when the job trains one. */
function accrueGeneralTrack(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  jobType: number,
  raiseHelps: boolean,
): void {
  const track = generalTrackFor(ctx, jobType);
  if (track !== undefined) accrueWork(world, ctx, settler, track, 1, WHOLE_WORK, raiseHelps);
}

/** A whole work on the general track of `entity`'s trade; `raiseHelps` as in {@link grantWorkExperience}. */
export function grantProfessionExperience(
  world: World,
  ctx: SystemContext,
  entity: Entity,
  raiseHelps = false,
): void {
  const job = personJobOf(world, ctx.content, entity);
  if (job !== null) accrueGeneralTrack(world, ctx, entity, job, raiseHelps);
}

/** One completed batch: the product it made and its share of a work ({@link craftWorkShare}). */
export interface CompletedBatch {
  readonly product: number;
  readonly share: WorkShare;
}

/** Each completed batch trains one present operator on the track its product resolves to, by its share. */
export function grantProductionExperience(
  world: World,
  ctx: SystemContext,
  batches: readonly CompletedBatch[],
  operators: WorkplaceOperators,
): void {
  if (operators.kind === 'unstaffed') return;
  for (const [index, op] of operators.operators.slice(0, batches.length).entries()) {
    const s = world.tryGet(op, Settler);
    const batch = batches[index];
    if (s === undefined || s.jobType === null || isCarrierJob(ctx, s.jobType) || batch === undefined)
      continue;
    // Nothing adds to a calf; the wares of its slaughter earn the bonus.
    const raiseHelps = livestockTribeOfGood(ctx.content, batch.product) === null;
    grantWorkExperience(world, ctx, op, batch.product, 1, batch.share, raiseHelps);
  }
}

/**
 * Grant a settler carry XP for one delivery that landed in a store, accruing the `carrier general`
 * track's `experienceFactor`. Authored: everyone hauls sometimes, but only the transport trade trains on
 * it, and a blocked deposit or flag drop trains nothing. Per-landed-delivery is the same approximated
 * trigger as {@link grantProductionExperience}.
 */
export function grantCarryExperience(world: World, ctx: SystemContext, settler: Entity): void {
  const s = world.tryGet(settler, Settler);
  if (s !== undefined && s.jobType !== null && isCarrierJob(ctx, s.jobType))
    accrueGeneralTrack(world, ctx, settler, s.jobType, false);
}

/** What a deal struck at a market teaches its trader. */
const DEAL_SHARE: WorkShare = { numerator: 1, denominator: 2 };

/** Teach `merchant` by a deal he struck at a market. A trader on a route learns from the way instead
 *  (`walk-learning.ts`), whatever he trades at its ends. Owner's ruling. */
export function grantDealExperience(world: World, ctx: SystemContext, merchant: Entity): void {
  if (isTraderJob(ctx.content, world.tryGet(merchant, Settler)?.jobType ?? null))
    grantPartialWork(world, ctx, merchant, DEAL_SHARE);
}

/**
 * The fight-experience buckets, which back no `HumanJobExperienceType` record. Our rule, a departure from
 * the original's per-weapon-class buckets: every person keeps one personal fight counter that every
 * weapon but the catapult trains and reads, so a change of weapon keeps it; a map's fight experience
 * lowers to it. The catapult keeps its own bucket (`logicdefines.inc`
 * `JOB_EXPERIENCE_TYPE_FIGHT_CATAPULT`), read raw as the commander's aim.
 */
export const FIGHT_EXPERIENCE_TYPE = {
  PERSONAL: PERSONAL_FIGHT_TRACK,
  CATAPULT: CATAPULT_FIGHT_TRACK,
} as const;

/** The raw XP the catapult bucket gains per landed hit. Original behavior. */
const CATAPULT_EXPERIENCE_PER_HIT = 1;
/** The raw XP the catapult bucket holds at most. Original behavior. */
const CATAPULT_EXPERIENCE_MAX = 10_000;

/**
 * The fine units the personal fight counter stores per point, so a part of a point is kept. Our rule: 48
 * makes every blow-time rate below a whole number of units per tick at {@link TICKS_PER_SECOND}. Read the
 * counter only through `personalFightPoints` (whole points) or `personalFightUnits` (`bonus.ts`).
 */
export const FIGHT_EXPERIENCE_UNITS_PER_POINT = 48;
/** {@link FIGHT_EXPERIENCE_FULL} in the counter's stored units. */
export const FIGHT_EXPERIENCE_FULL_UNITS = FIGHT_EXPERIENCE_FULL * FIGHT_EXPERIENCE_UNITS_PER_POINT;
/** The scale of the fight-experience factors: full experience in units times percent, so each stored unit
 *  is one step of a percent's effect and the bonus grows smoothly within a point. */
export const FIGHT_EXPERIENCE_FACTOR_SCALE = FIGHT_EXPERIENCE_FULL_UNITS * PERCENT;

/** `points` of the personal fight counter in its stored units. */
export function fightUnitsOfPoints(points: number): number {
  return points * FIGHT_EXPERIENCE_UNITS_PER_POINT;
}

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

/** The fight points animals teach a person at most; past them only a fight with people does. Owner's ruling:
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

/** Full fight experience in units times percent, the scale a slowed gain's share is kept in. */
const FIGHT_GAIN_SCALE = FIGHT_EXPERIENCE_FULL_UNITS * PERCENT;

/** The part of a fight gain of `units` a person whose counter holds `heldUnits` earns, rounded to the
 *  nearest unit. */
export function slowedFightUnits(units: number, heldUnits: number): number {
  const held = Math.min(Math.max(heldUnits, 0), FIGHT_EXPERIENCE_FULL_UNITS);
  const kept = FIGHT_GAIN_SCALE - (PERCENT - FIGHT_GAIN_PCT_AT_FULL) * held;
  return Math.floor((2 * units * kept + FIGHT_GAIN_SCALE) / (2 * FIGHT_GAIN_SCALE));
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

/**
 * The fight-experience bucket a `weaponMainType` accrues into: the catapult's own, the personal counter for
 * every other weapon class, and `undefined` for no class.
 */
export function fightExperienceTypeFor(weaponMainType: number): number | undefined {
  if (weaponMainType === WEAPON_MAIN_TYPE.CATAPULT) return FIGHT_EXPERIENCE_TYPE.CATAPULT;
  return weaponMainType === WEAPON_MAIN_TYPE.NONE ? undefined : FIGHT_EXPERIENCE_TYPE.PERSONAL;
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

/** The defence points a person holds at most, well short of a bowman's: archers are who defends best. Our rule. */
export const DEFENCE_EXPERIENCE_FULL = 40;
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
 *  A carried raise adds nothing to them. Owner's ruling.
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
