import {
  JOB_BUILDER,
  JOB_CARRIER,
  JOB_COLLECTOR,
  JOB_PRIEST,
  JOB_SCOUT,
  JOB_SMITH,
  JOB_TRADER,
} from '@open-northland/content/catalog/jobs';
import { TempleRites } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { experienceGainLines, formatTradePoints } from '../../src/hud/experience-gain.js';

const track = (jobType: number, id = 'general') => ({ id, jobType });

describe('what a trade’s experience gives', () => {
  const copy = () => messages().hud.experienceGain;

  it('names the effect of each kind of work at the percent he reads', () => {
    const at = (jobType: number, id?: string) => experienceGainLines(track(jobType, id), undefined, 50, []);
    expect(at(JOB_BUILDER)).toEqual([formatMessage(copy().pace, { pct: 50 })]);
    expect(at(JOB_COLLECTOR, 'collector_wood')).toEqual([formatMessage(copy().pace, { pct: 50 })]);
    expect(at(JOB_COLLECTOR, 'collector_mushroom')).toEqual([formatMessage(copy().mushroom, { pct: 50 })]);
    expect(at(JOB_CARRIER)).toEqual([formatMessage(copy().pairs, { pct: 50 })]);
    expect(at(JOB_SCOUT)).toEqual([
      formatMessage(copy().sight, {
        hexes: systems.SCOUT_VISION_NODES + systems.SCOUT_SIGHT_AT_FULL_NODES / 2,
        novice: systems.SCOUT_VISION_NODES,
      }),
    ]);
    const pieces = systems.experienceBonusTenths(50) / systems.OUTPUT_TENTHS_PER_UNIT;
    expect(at(JOB_SMITH)).toEqual([formatMessage(copy().cycle, { units: String(pieces).replace('.', ',') })]);
  });

  it('adds the grace of an offering for a priest whose nation holds rites', () => {
    const templeRites = TempleRites.parse({
      goodType: 8,
      gracePerUnit: 20,
      graceMax: 100,
      divineCare: { seconds: 1, leftPct: 1, graceAtTen: 1 },
      goldenAge: { seconds: 1, bonusTenths: 1, graceAtTen: 1 },
    });
    const lines = (rites: boolean) =>
      experienceGainLines(track(JOB_PRIEST), rites ? { templeRites } : {}, 100, []);
    expect(lines(false)).toHaveLength(2);
    expect(lines(true).slice(2)).toEqual([formatMessage(copy().grace, { grace: 30, novice: 20 })]);
  });

  it('tells a trader of the second deal only where his people raise a bazaar', () => {
    const BAZAAR = 62;
    const market = {
      purse: 1,
      buyPct: 100,
      sellFloorPct: 1,
      buyCeilingPct: 100,
      recoverySeconds: 1,
      goods: [],
    };
    const technology = { houses: [{ house: BAZAAR, jobs: [], goods: [] }] };
    const lines = (raises: boolean) =>
      experienceGainLines(track(JOB_TRADER), raises ? { technology } : {}, 50, [{ typeId: BAZAAR, market }]);
    const pairs = formatMessage(copy().pairs, { pct: 50 });
    expect(lines(false)).toEqual([pairs]);
    expect(lines(true)).toEqual([pairs, formatMessage(copy().deals, { pct: 50 })]);
  });
});

it('never rounds points up to more than were earned', () => {
  expect([0.29, 9.99, 57.9, 324].map(formatTradePoints)).toEqual(['0,2', '9,9', '57', '324']);
});
