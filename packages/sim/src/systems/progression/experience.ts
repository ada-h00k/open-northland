import {
  type ContentSet,
  DEFAULT_BASE_REPEAT_COUNTER,
  type HumanJobExperienceType,
  MISSION_BEHAVIOUR,
} from '@open-northland/data';
import {
  hasMissionBehaviour,
  noteSettlerProgress,
  Settler,
  SettlerProgress,
  type SettlerProgressState,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import {
  carriedExperienceRaise,
  raisedExperience,
  spendExperienceRaise,
} from '../equipment/experience-raise.js';
import { isHeroJob, isTraderJob, livestockTribeOfGood, personJobOf } from '../readviews/index.js';
import { recordSkillEarned } from '../statistics/experience.js';
import { isCarrierJob, type WorkplaceOperators } from '../stores/index.js';
import { readsMostOn } from './bonus.js';
import {
  accrueExperience,
  EXPERIENCE_MASTERY_XP,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
  FIGHT_EXPERIENCE_UNITS_PER_POINT,
  generalTrackFor,
  MAX_EXPERIENCE_REPEATS,
  trackFor,
} from './experience-counters.js';
import { practiceGainPct } from './practice.js';

/**
 * A novice's strokes per unit for this `(job, good)` pairing: the track's `baserepeatcounter`, the base
 * that `unitStrokeHundredths` cuts down by experience and tool. A pairing no track covers costs the record
 * default, as in the original. Never below one stroke.
 */
export function workRepeatsFor(ctx: SystemContext, jobType: number | null, goodType: number): number {
  if (jobType === null) return DEFAULT_BASE_REPEAT_COUNTER;
  return Math.max(1, trackFor(ctx, jobType, goodType)?.baseRepeatCounter ?? DEFAULT_BASE_REPEAT_COUNTER);
}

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
 * summed under full fight experience.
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
