import {
  CATAPULT_FIGHT_TRACK,
  FIGHT_EXPERIENCE_FULL,
  type HumanJobExperienceType,
  MISSION_BEHAVIOUR,
  PERSONAL_FIGHT_TRACK,
} from '@open-northland/data';
import { hasMissionBehaviour, noteSettlerProgress, SettlerProgress } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { WEAPON_MAIN_TYPE } from '../readviews/combat.js';

/** The experience counters a person holds: which one an action trains, in what units and how far. */

const PERCENT = 100;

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

/** A job's general (no-good) experience track, or `undefined` when the job trains none; unlike
 *  {@link trackFor} it never resolves a good-specific track. */
export function generalTrackFor(ctx: ContentContext, jobType: number): HumanJobExperienceType | undefined {
  return ctx.content.jobExperience.find((t) => t.jobType === jobType && t.goodTypes.length === 0);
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

/**
 * The fine units the personal fight counter stores per point, so a part of a point is kept. Our rule: 48
 * makes every blow-time rate below a whole number of units per tick at the sim's tick rate. Read the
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

/** The defence points a person holds at most, well short of a bowman's: archers are who defends best. Our rule. */
export const DEFENCE_EXPERIENCE_FULL = 40;

/**
 * The fight-experience bucket a `weaponMainType` accrues into: the catapult's own, the personal counter for
 * every other weapon class, and `undefined` for no class.
 */
export function fightExperienceTypeFor(weaponMainType: number): number | undefined {
  if (weaponMainType === WEAPON_MAIN_TYPE.CATAPULT) return FIGHT_EXPERIENCE_TYPE.CATAPULT;
  return weaponMainType === WEAPON_MAIN_TYPE.NONE ? undefined : FIGHT_EXPERIENCE_TYPE.PERSONAL;
}

/** A script may bar a unit from ever getting better at its trade (`MISSIONS.md`, behaviour bit 11). Returns
 *  what the counter gained, 0 for a barred or capped one. */
export function accrueExperience(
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
