import type { ContentSet } from '@open-northland/data';
import type { ExperienceStar } from '@open-northland/render';
import { bucketedWhere, systems, type TileBox, type WorldSnapshot } from '@open-northland/sim';
import {
  customRulesIn,
  heldJobType,
  ownerPlayerOf,
  playedJobType,
  type SnapshotEntity,
  settlerExperienceOf,
  settlerPracticeOf,
  settlerSkillOf,
  settlerTribeOf,
} from '@open-northland/world/game/snapshot/index';
import { overheadMarks } from './overhead-marks.js';

/**
 * The experience a star's size steps by, and the experience its largest size needs. Original behavior
 * (reading, unconfirmed against the running original): a star shows from a quarter of the range and
 * grows a size per quarter, so it is largest at full experience.
 */
export const STAR_TIER_STEP = 25;
export const STAR_FULL = 100;

/** What the projection resolves outside the snapshot. */
export interface ExperienceStarInputs {
  /** Whether a trade is a soldier's. */
  readonly isSoldierJob: (jobType: number) => boolean;
  /** The job a person's trade rows key by: its trade, or a monster's species' played job. */
  readonly heldJobOf: (e: SnapshotEntity) => number | undefined;
  /** The experience tracks (`humanjobexperiencetypes` ids) a trade trains. */
  readonly tradeTracksOf: (jobType: number) => readonly number[];
  /** The job a person is played as, whose tracks its trade star reads: a soldier's weapon class trains
   *  none of the soldier's. */
  readonly playedJobOf: (e: SnapshotEntity) => number | undefined;
  /** The most a person's nation reads for `jobType`, in percent. */
  readonly maxPctOf: (e: SnapshotEntity, jobType: number) => number;
  /** The seat whose selected people show their trade star; null for a spectator. */
  readonly viewer: number | null;
  readonly selected?: ReadonlySet<number> | undefined;
}

/** {@link ExperienceStarInputs}' content rules, resolved once from the running content. */
export function experienceStarRules(
  content: ContentSet,
): Pick<ExperienceStarInputs, 'isSoldierJob' | 'heldJobOf' | 'tradeTracksOf' | 'playedJobOf' | 'maxPctOf'> {
  const tracks = new Map<number, number[]>();
  for (const t of content.jobExperience) {
    const held = tracks.get(t.jobType);
    if (held === undefined) tracks.set(t.jobType, [t.typeId]);
    else held.push(t.typeId);
  }
  return {
    isSoldierJob: (jobType) => systems.isSoldierJob(content, jobType),
    heldJobOf: (e) => heldJobType(content, e),
    tradeTracksOf: (jobType) => tracks.get(jobType) ?? NO_TRACKS,
    playedJobOf: (e) => playedJobType(content, e),
    maxPctOf: (e, jobType) => {
      const tribe = settlerTribeOf(e);
      // A person of no tribe carries no nation, so it reads the common most.
      if (tribe === undefined) return systems.experienceMaxPctIn(undefined, jobType);
      return systems.experienceMaxPctOf(content, tribe, jobType);
    },
  };
}

const NO_TRACKS: readonly number[] = [];

/**
 * Each on-screen person's stars, ascending by id. Only units standing in `box` are read; no box reads
 * the whole map. Original behavior (reading, unconfirmed against the running original):
 * - every soldier, whoever owns him, wears a star for his personal fight experience (our rule: one
 *   counter for every weapon, full at a hundred points earned by blow time);
 * - the player's own selected people wear a second star for experience in their trade.
 * Approximation: the trade star reads the best of the trade's tracks with its school practice, as the panel
 * does, where the original reads its job-efficiency factor.
 */
export function computeExperienceStars(
  snapshot: WorldSnapshot,
  inputs: ExperienceStarInputs,
  box?: TileBox,
): ExperienceStar[] {
  const candidates = { wearers: SEASONED_FIGHTERS, selected: inputs.selected };
  const slowdown = customRulesIn(snapshot).learningSlowdownFactor;
  return overheadMarks(snapshot, candidates, box, (e, { x, y }): ExperienceStar | undefined => {
    if (e.components.Person === undefined) return undefined;
    const jobType = inputs.heldJobOf(e);
    if (jobType === undefined) return undefined;
    const experience = settlerExperienceOf(e.components);
    const weaponTier = inputs.isSoldierJob(jobType) ? starTier(systems.personalFightPoints(experience)) : 0;
    const tradeJob = wearsTradeStar(e, inputs) ? inputs.playedJobOf(e) : undefined;
    const jobTier =
      tradeJob === undefined ? 0 : starTier(bestTradeSkill(e, tradeJob, slowdown, inputs)?.percent ?? 0);
    if (weaponTier === 0 && jobTier === 0) return undefined;
    return { id: e.id, x, y, weaponTier, jobTier };
  });
}

/** A star's size `1..4` for an experience percent, 0 below the first quarter. */
export function starTier(percent: number): number {
  return Math.trunc(Math.min(percent, STAR_FULL) / STAR_TIER_STEP);
}

function wearsTradeStar(e: SnapshotEntity, inputs: ExperienceStarInputs): boolean {
  return inputs.viewer !== null && inputs.selected?.has(e.id) === true && ownerPlayerOf(e) === inputs.viewer;
}

/** A trade's best-trained track with the percent it reads. */
export interface TradeSkill {
  readonly track: number;
  readonly percent: number;
}

/** The track of `jobType` that `e` reads highest, school practice included; undefined for a trade that trains
 *  none. */
export function bestTradeSkill(
  e: SnapshotEntity,
  jobType: number,
  slowdown: number,
  inputs: Pick<ExperienceStarInputs, 'tradeTracksOf' | 'maxPctOf'>,
): TradeSkill | undefined {
  const maxPct = inputs.maxPctOf(e, jobType);
  const skill = settlerSkillOf(e.components);
  const practised = systems.practisedPoints(settlerPracticeOf(e.components), jobType);
  const practicePct = systems.practicePercent(practised, slowdown);
  let best: TradeSkill | undefined;
  for (const track of inputs.tradeTracksOf(jobType)) {
    const percent = systems.experiencePercentWithPractice(skill.get(track) ?? 0, practicePct, maxPct);
    if (best === undefined || percent > best.percent) best = { track, percent };
  }
  return best;
}

/** The people whose personal fight experience reaches the first star. The test needs no content, so the
 *  trade is the reader's. */
export const SEASONED_FIGHTERS = bucketedWhere(
  isSeasoned,
  'star wearers',
  { values: ['SettlerProgress'], presence: ['Person'] },
  'few',
);

function isSeasoned(e: SnapshotEntity): boolean {
  return (
    e.components.Person !== undefined &&
    starTier(systems.personalFightPoints(settlerExperienceOf(e.components))) > 0
  );
}
