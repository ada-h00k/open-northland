import {
  JOB_BUILDER,
  JOB_CARRIER,
  JOB_COLLECTOR,
  JOB_PRIEST,
  JOB_SCOUT,
  JOB_SMITH,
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
    const at = (jobType: number, id?: string) => experienceGainLines(track(jobType, id), undefined, 50);
    expect(at(JOB_BUILDER)).toEqual([formatMessage(copy().pace, { times: '1,5' })]);
    expect(at(JOB_COLLECTOR, 'collector_wood')).toEqual([formatMessage(copy().pace, { times: '1,5' })]);
    expect(at(JOB_COLLECTOR, 'collector_mushroom')).toEqual([formatMessage(copy().mushroom, { pct: 50 })]);
    expect(at(JOB_CARRIER)).toEqual([formatMessage(copy().pairs, { pct: 50 })]);
    expect(at(JOB_SCOUT)).toEqual([
      formatMessage(copy().sight, { hexes: systems.SCOUT_SIGHT_AT_FULL_NODES / 2 }),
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
      experienceGainLines(track(JOB_PRIEST), rites ? { templeRites } : {}, 100);
    expect(lines(false)).toHaveLength(1);
    expect(lines(true).slice(1)).toEqual([formatMessage(copy().grace, { grace: 30 })]);
  });
});

it('never rounds points up to more than were earned', () => {
  expect([0.29, 9.99, 57.9, 324].map(formatTradePoints)).toEqual(['0,2', '9,9', '57', '324']);
});
