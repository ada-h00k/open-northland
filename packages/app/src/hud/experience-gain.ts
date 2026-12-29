import {
  JOB_BREEDER,
  JOB_BUILDER,
  JOB_CARRIER,
  JOB_COLLECTOR,
  JOB_FARMER,
  JOB_FISHER,
  JOB_HERBALIST,
  JOB_HUNTER,
  JOB_PRIEST,
  JOB_SCOUT,
  JOB_TRADER,
} from '@open-northland/content/catalog/jobs';
import type { ContentSet } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';

const PERCENT = 100;
/** Decimals of a pace and of a cycle's extra pieces. */
const TENTHS = 1;

/** Points under this many show their tenths: a few already read as a tenth of the full percent. */
const FEW_POINTS = 10;
const TENTHS_PER_POINT = 10;

/** A trade's skill points in words, never rounded up to more than were earned. */
export function formatTradePoints(points: number): string {
  if (points >= FEW_POINTS) return formatNumber(Math.floor(points));
  return formatNumber(Math.floor(points * TENTHS_PER_POINT) / TENTHS_PER_POINT, TENTHS);
}

/** What the messages of a trade's skill take. */
export const tradeFigures = (skill: {
  readonly points: number;
  readonly percent: number;
}): { points: string; full: string; percent: string } => ({
  points: formatTradePoints(skill.points),
  full: formatNumber(systems.EXPERIENCE_MASTERY_POINTS),
  percent: formatNumber(Math.round(skill.percent)),
});

/** The collector's track whose work is picked in a single move. */
const MUSHROOM_TRACK = 'collector_mushroom';

type Track = Pick<ContentSet['jobExperience'][number], 'id' | 'jobType'>;
type Tribe = Pick<ContentSet['tribes'][number], 'templeRites'>;

/** What an experience of `percent` on `track` gives a worker of `tribe`, a line for each effect, the main one
 *  first. */
export function experienceGainLines(track: Track, tribe: Tribe | undefined, percent: number): string[] {
  const copy = messages().hud.experienceGain;
  const pct = formatNumber(Math.round(percent));
  const pace = formatMessage(copy.pace, { times: formatNumber(1 + percent / PERCENT, TENTHS) });
  const share = (most: number): string => formatNumber(Math.trunc((most * percent) / PERCENT));
  switch (track.jobType) {
    case JOB_COLLECTOR:
      return track.id === MUSHROOM_TRACK ? [formatMessage(copy.mushroom, { pct })] : [pace];
    case JOB_BUILDER:
      return [pace];
    case JOB_FISHER:
      return [pace, formatMessage(copy.secondFish, { pct: share(systems.SECOND_FISH_PCT_AT_FULL) })];
    case JOB_FARMER:
    case JOB_HERBALIST:
      return [formatMessage(copy.doubleHarvest, { pct }), pace];
    case JOB_HUNTER:
      return [formatMessage(copy.kill, { pct: share(systems.SKILL_CADAVER_PCT) })];
    case JOB_CARRIER:
      return [formatMessage(copy.pairs, { pct })];
    case JOB_TRADER:
      return [formatMessage(copy.trade, { pct })];
    case JOB_SCOUT:
      return [formatMessage(copy.sight, { hexes: formatNumber(systems.scoutSightBonusAt(percent)) })];
    case JOB_PRIEST:
      return priestLines(tribe, percent);
    default: {
      const pieces = systems.experienceBonusTenths(percent) / systems.OUTPUT_TENTHS_PER_UNIT;
      const template = track.jobType === JOB_BREEDER ? copy.slaughter : copy.cycle;
      return [formatMessage(template, { units: formatNumber(pieces, TENTHS) })];
    }
  }
}

function priestLines(tribe: Tribe | undefined, percent: number): string[] {
  const copy = messages().hud.experienceGain;
  const lines = [
    formatMessage(copy.blessing, {
      radius: formatNumber(systems.blessingRadiusAt(percent)),
      health: formatNumber(systems.blessingHitpointsAt(percent)),
    }),
  ];
  const rites = tribe?.templeRites;
  if (rites !== undefined)
    lines.push(formatMessage(copy.grace, { grace: formatNumber(systems.graceOfUnitAt(rites, percent)) }));
  return lines;
}
