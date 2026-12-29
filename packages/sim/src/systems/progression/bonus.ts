import { DEFENCE_TRACK, type HumanJobExperienceType } from '@open-northland/data';
import { learningSlowdownFactor, Settler, SettlerProgress } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { personJobOf } from '../readviews/people/stage.js';
import { experienceMaxPctOf } from '../readviews/tribes/nation-traits.js';
import { isCarrierJob } from '../stores/index.js';
import {
  DEFENCE_EXPERIENCE_FULL,
  FIGHT_EXPERIENCE_FULL_UNITS,
  FIGHT_EXPERIENCE_TYPE,
  FIGHT_EXPERIENCE_UNITS_PER_POINT,
  fightExperienceTypeFor,
  generalTrackFor,
  trackFor,
} from './experience.js';
import { practicePercent, practisedPoints } from './practice.js';

/**
 * The experience curve. A track accrues its `experienceFactor` per completed work and the curve reads that
 * total, so the factor is the track's learning rate: a factor-100 trade learns a whole work from each, the
 * builder (7) one from some fourteen swings.
 *
 * Our rule: a person starts at 0 percent and reaches 100 after {@link EXPERIENCE_MASTERY_WORKS} works. What a
 * work adds falls evenly on the way, the first one {@link FIRST_WORK_WEIGHT} times the last. The original's
 * hyperbola gave 51 percent after 5 works and 100 after 162.
 */

/** Raw XP of one whole work, a factor-100 track's. */
export const EXPERIENCE_XP_PER_WORK = 100;
/** Whole works at which {@link experiencePercent} first reaches its most. */
export const EXPERIENCE_MASTERY_WORKS = 100;
/** The raw XP at which {@link experiencePercent} first reaches its most. */
export const EXPERIENCE_MASTERY_XP = EXPERIENCE_MASTERY_WORKS * EXPERIENCE_XP_PER_WORK;

const PERCENT = 100;

/** What the first work adds against the last. */
export const FIRST_WORK_WEIGHT = 3;
export const LAST_WORK_WEIGHT = 1;

/**
 * The experience percent at raw `xp` on any track, in [0, `maxPct`]: the weights of the works done against the
 * weights of all, in exact integers. Our rule: a nation whose `experienceMaxPct` for the job is above 100 gets
 * that much more from every work, so it reaches its most with the works that bring the others to 100.
 */
export function experiencePercent(xp: number, maxPct: number = PERCENT): number {
  const worked = Math.min(Math.max(Math.trunc(xp), 0), EXPERIENCE_MASTERY_XP);
  const fall = (FIRST_WORK_WEIGHT - LAST_WORK_WEIGHT) * worked;
  const done = worked * (2 * FIRST_WORK_WEIGHT * EXPERIENCE_MASTERY_XP - fall);
  const all = (FIRST_WORK_WEIGHT + LAST_WORK_WEIGHT) * EXPERIENCE_MASTERY_XP ** 2;
  return Math.trunc((maxPct * done) / all);
}

/** The experience percent of raw work `xp` on a track with a trade's practice percent added on top, in
 *  [0, `maxPct`]: practice adds its percentage points to what work reads. Our rule. */
export function experiencePercentWithPractice(
  xp: number,
  practicePct: number,
  maxPct: number = PERCENT,
): number {
  return Math.min(maxPct, experiencePercent(xp, maxPct) + Math.max(0, practicePct));
}

/**
 * Completed-work repeats a settler's raw XP on `track` represents: accrual adds `experienceFactor` per
 * completed work, so dividing it back out recovers the count the `needfor*` requirement gates and the
 * experience rows are stated in. Partial credit truncates, and a rate-0 track represents no repeats.
 */
export function experienceRepeats(xp: number, track: HumanJobExperienceType): number {
  return track.experienceFactor > 0 ? Math.trunc(xp / track.experienceFactor) : 0;
}

/** Requirements sum only the named tracks; XP retains the saved factor-scaled encoding. */
export function requirementRepeats(
  tracks: readonly HumanJobExperienceType[],
  experience: ReadonlyMap<number, number>,
  expTypes: readonly number[],
): number {
  let repeats = 0;
  // Plain loops: the gate is asked per settler per good, and a closure per track adds up.
  for (let i = 0; i < expTypes.length; i++) {
    const id = expTypes[i] as number;
    let track: HumanJobExperienceType | undefined;
    for (let t = 0; t < tracks.length && track === undefined; t++) {
      if (tracks[t]?.typeId === id) track = tracks[t];
    }
    const xp = experience.get(id) ?? 0;
    repeats += track === undefined ? xp : experienceRepeats(xp, track);
  }
  return repeats;
}

/** The raw XP worth `repeats` on an optional track - {@link experienceRepeats}' inverse. */
export function rawXpForRepeats(track: HumanJobExperienceType | undefined, repeats: number): number {
  return repeats * (track?.experienceFactor ?? 1);
}

/**
 * A worker's experience percent for working `goodType`, read off his skill on the track its work accrues
 * into ({@link trackFor}; the general track for a good-less work, `null`, the builder's), up to the most
 * his nation reads for the job. The trade's practice adds to every track of it
 * ({@link experiencePercentWithPractice}). 0 for a gone or jobless worker, a pairing with no track, or a
 * carrier: what he learned carrying pays there alone ({@link tradeExperiencePercent}).
 */
export function jobExperiencePercent(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  goodType: number | null,
): number {
  const skill = workSkillOf(world, ctx, worker, goodType);
  if (skill === null) return 0;
  return experiencePercentWithPractice(skill.xp, skill.practicePct, skill.maxPct);
}

/** The experience percent of `person` in the trade he holds, off its general track: what a carrier's lifts, a
 *  trader's deals, a scout's sight and a priest's blessing read. */
export function tradeExperiencePercent(world: World, ctx: ContentContext, person: Entity): number {
  const job = personJobOf(world, ctx.content, person);
  const track = job === null ? undefined : generalTrackFor(ctx, job);
  if (job === null || track === undefined) return 0;
  const xp = world.tryGet(person, SettlerProgress)?.skill?.get(track.typeId) ?? 0;
  return xp <= 0
    ? 0
    : experiencePercent(xp, experienceMaxPctOf(ctx.content, world.get(person, Settler).tribe, job));
}

/** What {@link jobExperiencePercent} reads a worker's percent off. */
interface WorkSkill {
  readonly track: HumanJobExperienceType;
  readonly xp: number;
  readonly maxPct: number;
  readonly practicePct: number;
}

function workSkillOf(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  goodType: number | null,
): WorkSkill | null {
  const job = personJobOf(world, ctx.content, worker);
  if (job === null || isCarrierJob(ctx, job)) return null;
  const track = goodType === null ? generalTrackFor(ctx, job) : trackFor(ctx, job, goodType);
  if (track === undefined) return null;
  const progress = world.get(worker, SettlerProgress);
  return {
    track,
    xp: progress.skill?.get(track.typeId) ?? 0,
    maxPct: experienceMaxPctOf(ctx.content, world.get(worker, Settler).tribe, job),
    practicePct:
      progress.practice === undefined
        ? 0
        : practicePercent(practisedPoints(progress, job), learningSlowdownFactor(world)),
  };
}

/** A worker's {@link jobExperiencePercent} as it builds up: the percent of his skill alone, then with his
 *  nation's own learning, then with his practice. */
export interface ExperienceSteps {
  readonly track: HumanJobExperienceType;
  readonly skill: number;
  readonly withNation: number;
  readonly withPractice: number;
}

/** Null where {@link jobExperiencePercent} reads no track. */
export function jobExperienceSteps(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  goodType: number | null,
): ExperienceSteps | null {
  const skill = workSkillOf(world, ctx, worker, goodType);
  if (skill === null) return null;
  return {
    track: skill.track,
    skill: experiencePercent(skill.xp),
    withNation: experiencePercent(skill.xp, skill.maxPct),
    withPractice: experiencePercentWithPractice(skill.xp, skill.practicePct, skill.maxPct),
  };
}

/** A person's personal fight counter in its stored units ({@link FIGHT_EXPERIENCE_UNITS_PER_POINT} a
 *  point), at most full. */
export function personalFightUnits(experience: ReadonlyMap<number, number>): number {
  const held = experience.get(FIGHT_EXPERIENCE_TYPE.PERSONAL) ?? 0;
  return Math.min(Math.max(held, 0), FIGHT_EXPERIENCE_FULL_UNITS);
}

/** A person's personal fight counter in whole points, a part of a point truncated. */
export function personalFightPoints(experience: ReadonlyMap<number, number>): number {
  return Math.trunc(personalFightUnits(experience) / FIGHT_EXPERIENCE_UNITS_PER_POINT);
}

/** A person's defence counter in whole points, a part of a point truncated, at most full. */
export function defencePoints(experience: ReadonlyMap<number, number>): number {
  const held = (experience.get(DEFENCE_TRACK) ?? 0) / FIGHT_EXPERIENCE_UNITS_PER_POINT;
  return Math.min(Math.max(Math.trunc(held), 0), DEFENCE_EXPERIENCE_FULL);
}

/** The points a person aims a building's arrows by in an alarm: what he learned doing it, or his fight
 *  points when he holds more, as a hunter or a former soldier may. Our rule. */
export function shelterAimPoints(experience: ReadonlyMap<number, number>): number {
  return Math.max(defencePoints(experience), personalFightPoints(experience));
}

/** {@link personalFightUnits} of a settler; 0 for one with no progress. */
export function settlerFightUnits(world: World, e: Entity): number {
  const progress = world.tryGet(e, SettlerProgress);
  return progress === undefined ? 0 : personalFightUnits(progress.experience);
}

/** The fight units a blow with `weaponMainType` draws on: the personal counter for a class that trains
 *  it, 0 for the catapult or no class. */
export function fightUnitsWith(
  experience: ReadonlyMap<number, number>,
  weaponMainType: number | null | undefined,
): number {
  if (weaponMainType == null) return 0;
  return fightExperienceTypeFor(weaponMainType) === FIGHT_EXPERIENCE_TYPE.PERSONAL
    ? personalFightUnits(experience)
    : 0;
}

/** The scale of the fight-experience factors: full experience in units times percent, so each stored unit
 *  is one step of a percent's effect and the bonus grows smoothly within a point. */
export const FIGHT_EXPERIENCE_FACTOR_SCALE = FIGHT_EXPERIENCE_FULL_UNITS * PERCENT;
/** The percent full fight experience adds to the damage a person deals. Our rule. */
export const FIGHT_EXPERIENCE_DEALT_PCT_AT_FULL = 40;
/** The percent full fight experience takes off the damage a person is dealt. Our rule. */
export const FIGHT_EXPERIENCE_TAKEN_PCT_AT_FULL = 40;

/** The dealt-damage factor at fight `units` (stored units, not points), over
 *  {@link FIGHT_EXPERIENCE_FACTOR_SCALE}: linear from x1 at 0 to x1.4 at full. */
function fightExperienceDealtFactor(units: number): number {
  return FIGHT_EXPERIENCE_FACTOR_SCALE + FIGHT_EXPERIENCE_DEALT_PCT_AT_FULL * clampedUnits(units);
}

/** The taken-damage factor at fight `units` (stored units, not points), over
 *  {@link FIGHT_EXPERIENCE_FACTOR_SCALE}: linear from x1 at 0 to x0.6 at full. */
export function fightExperienceTakenFactor(units: number): number {
  return FIGHT_EXPERIENCE_FACTOR_SCALE - FIGHT_EXPERIENCE_TAKEN_PCT_AT_FULL * clampedUnits(units);
}

function clampedUnits(units: number): number {
  return Math.min(Math.max(Math.trunc(units), 0), FIGHT_EXPERIENCE_FULL_UNITS);
}

/**
 * The dealt-damage factor of a striker's fight `units` and his carried `dealtPct`, over
 * {@link FIGHT_EXPERIENCE_FACTOR_SCALE}. Our rule: the two raises add, so full experience (+40%) with a
 * 140 strength amulet (+40%) deals x1.80, not x1.96.
 */
export function dealtDamageFactor(units: number, dealtPct: number = PERCENT): number {
  return fightExperienceDealtFactor(units) + (dealtPct - PERCENT) * (FIGHT_EXPERIENCE_FACTOR_SCALE / PERCENT);
}

/** `damage` raised once by the summed {@link dealtDamageFactor}, truncating. */
export function withDealtBonuses(damage: number, units: number, dealtPct: number = PERCENT): number {
  return Math.trunc((damage * dealtDamageFactor(units, dealtPct)) / FIGHT_EXPERIENCE_FACTOR_SCALE);
}

/**
 * `damage` a person with fight `units` takes under his carried `takenPct`, truncating once. Our rule: the
 * experience cut multiplies with the defence amulet, so full experience under a x0.6 amulet takes x0.36.
 */
export function withTakenBonuses(damage: number, units: number, takenPct: number = PERCENT): number {
  const experienceFactor = fightExperienceTakenFactor(units);
  if (takenPct === PERCENT && experienceFactor === FIGHT_EXPERIENCE_FACTOR_SCALE) return damage;
  return Math.trunc((damage * takenPct * experienceFactor) / (PERCENT * FIGHT_EXPERIENCE_FACTOR_SCALE));
}

/**
 * `base` weapon damage raised by the striker's fight `units` alone, truncating, so full experience adds
 * 40%. Our rule, a departure from the original's `base * 200 / (200 - hits)`.
 */
export function withFightExperience(base: number, units: number): number {
  if (base <= 0) return base;
  return withDealtBonuses(base, units);
}
