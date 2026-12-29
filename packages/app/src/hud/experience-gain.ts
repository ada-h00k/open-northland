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
/** Decimals of a cycle's extra pieces. */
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
}): { points: string; percent: string } => ({
  points: formatTradePoints(skill.points),
  percent: formatNumber(Math.round(skill.percent)),
});

/** The collector's track whose work is picked in a single move. */
const MUSHROOM_TRACK = 'collector_mushroom';

type Track = Pick<ContentSet['jobExperience'][number], 'id' | 'jobType'>;
type Tribe = Pick<ContentSet['tribes'][number], 'templeRites' | 'nation' | 'technology'>;
type Building = Pick<ContentSet['buildings'][number], 'typeId' | 'market'>;

/** What an experience of `percent` on `track` gives a worker of `tribe`, a line for each effect, the main one
 *  first. `buildings` tell whether his people raise a bazaar, where a trader also deals. */
export function experienceGainLines(
  track: Track,
  tribe: Tribe | undefined,
  percent: number,
  buildings: readonly Building[],
): string[] {
  const copy = messages().hud.experienceGain;
  const pct = formatNumber(Math.round(percent));
  const share = (most: number): string => formatNumber(Math.trunc((most * percent) / PERCENT));
  switch (track.jobType) {
    case JOB_COLLECTOR:
      return [formatMessage(track.id === MUSHROOM_TRACK ? copy.mushroom : copy.pace, { pct })];
    case JOB_BUILDER:
      return [formatMessage(copy.pace, { pct })];
    case JOB_FISHER:
      return [
        formatMessage(copy.casts, { pct }),
        formatMessage(copy.secondFish, { pct: share(systems.SECOND_FISH_PCT_AT_FULL) }),
      ];
    case JOB_FARMER:
    case JOB_HERBALIST:
      return [formatMessage(copy.doubleHarvest, { pct }), formatMessage(copy.harvests, { pct })];
    case JOB_HUNTER:
      return [formatMessage(copy.kill, { pct: share(systems.SKILL_CADAVER_PCT) })];
    case JOB_CARRIER:
      return [formatMessage(copy.pairs, { pct })];
    case JOB_TRADER: {
      const pairs = formatMessage(copy.pairs, { pct });
      return raisesBazaar(tribe, buildings) ? [pairs, formatMessage(copy.deals, { pct })] : [pairs];
    }
    case JOB_SCOUT: {
      const novice = tribe?.nation?.jobSightNodes[JOB_SCOUT] ?? systems.SCOUT_VISION_NODES;
      return [
        formatMessage(copy.sight, {
          hexes: formatNumber(novice + systems.scoutSightBonusAt(percent)),
          novice: formatNumber(novice),
        }),
      ];
    }
    case JOB_PRIEST:
      return priestLines(tribe, percent);
    default: {
      const pieces = systems.experienceBonusTenths(percent) / systems.OUTPUT_TENTHS_PER_UNIT;
      const template = track.jobType === JOB_BREEDER ? copy.slaughter : copy.cycle;
      return [formatMessage(template, { units: formatNumber(pieces, TENTHS) })];
    }
  }
}

function raisesBazaar(tribe: Tribe | undefined, buildings: readonly Building[]): boolean {
  const houses = tribe?.technology?.houses ?? [];
  return buildings.some(
    ({ market, typeId }) => market !== undefined && houses.some((row) => row.house === typeId),
  );
}

const NOVICE = 0;

function priestLines(tribe: Tribe | undefined, percent: number): string[] {
  const copy = messages().hud.experienceGain;
  const lines = [
    formatMessage(copy.blessing, {
      radius: formatNumber(systems.blessingRadiusAt(percent)),
      novice: formatNumber(systems.blessingRadiusAt(NOVICE)),
    }),
    formatMessage(copy.healing, {
      health: formatNumber(systems.blessingHitpointsAt(percent)),
      novice: formatNumber(systems.blessingHitpointsAt(NOVICE)),
    }),
  ];
  const rites = tribe?.templeRites;
  if (rites !== undefined) {
    lines.push(
      formatMessage(copy.grace, {
        grace: formatNumber(systems.graceOfUnitAt(rites, percent)),
        novice: formatNumber(systems.graceOfUnitAt(rites, NOVICE)),
      }),
    );
  }
  return lines;
}
