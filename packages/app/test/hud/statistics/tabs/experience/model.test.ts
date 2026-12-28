import { formatMessage, messages } from '@open-northland/i18n';
import {
  components,
  type Entity,
  type PlayerBuildingsView,
  type PlayerHistoryView,
  systems,
  TICKS_PER_MINUTE,
} from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { withNationTraits } from '../../../../../../sim/test/fixtures/content/nation.js';
import type { SeatPerson } from '../../../../../src/hud/statistics/seat-people.js';
import type { StatisticsNaming } from '../../../../../src/hud/statistics/tab.js';
import {
  type ExperienceStats,
  experienceLines,
  experienceRows,
  experienceTotals,
  unitSeries,
} from '../../../../../src/hud/statistics/tabs/experience/model.js';
import { historyOf, seatPerson } from '../../../../support/statistics.js';
import { BUILDER, CARRIER, experienceContent, JOINER, WOOD } from './support.js';

const content = experienceContent;
const MINUTE = TICKS_PER_MINUTE;
const WORK = systems.EXPERIENCE_XP_PER_WORK;
const TICKS = [10 * MINUTE, 20 * MINUTE];
const PLANK = 1;
const TILE = 2;
const WORKSHOP_TYPE = content.buildings[0]?.typeId ?? 0;
const WORKSHOP = 700;
const RAISED_MAX_PCT = 125;
const SITE = 600;
const numbered = (number: number): string =>
  formatMessage(messages().hud.statisticsBuildings.member, { number: String(number) });

const naming: StatisticsNaming = {
  jobLabel: (job) => `job ${job}`,
  goodLabel: (good) => `good ${good}`,
  buildingLabel: (type) => `building ${type}`,
  goodIdOf: () => undefined,
};

type Flows = Partial<Record<components.ExperienceFlow, readonly (readonly [number, readonly number[]])[]>>;

function stats(flows: Flows, fromTick = 0): ExperienceStats {
  const history: PlayerHistoryView = {
    ...historyOf(TICKS),
    ...Object.fromEntries(Object.entries(flows).map(([flow, columns]) => [flow, new Map(columns)])),
  };
  return { fromTick, history };
}

const worked = stats({
  skillWorked: [
    [JOINER.typeId, [2 * WORK, 6 * WORK]],
    [CARRIER.typeId, [0, 9 * WORK]],
  ],
  skillRaised: [[JOINER.typeId, [0, 2 * WORK]]],
  unitsBase: [
    [components.workGoodKey(JOINER.typeId, PLANK), [100, 300]],
    [components.workGoodKey(JOINER.typeId, TILE), [0, 100]],
  ],
  unitsSkill: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 50]]],
  unitsNationSkill: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 30]]],
  unitsTool: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 20]]],
  unitsNation: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 10]]],
  unitsHouse: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 50]]],
  unitsGoldenAge: [[components.workGoodKey(JOINER.typeId, PLANK), [0, 40]]],
});

const half = Math.trunc(systems.EXPERIENCE_MASTERY_XP / 2);
const skilled = (id: number, jobType: number | null, track: number, parts: Partial<SeatPerson> = {}) =>
  seatPerson(id, { jobType, skill: new Map([[track, half]]), ...parts });

const rowsOf = (
  of: ExperienceStats,
  people: readonly SeatPerson[],
  view: PlayerBuildingsView | null = null,
) => experienceRows(of, null, content, people, view, naming);

describe('the experience tab’s totals', () => {
  it('reads a whole game from its start and a later range from its first sample', () => {
    const whole = experienceTotals(worked);
    expect(whole.earned).toEqual({ worked: 15 * WORK, raised: 2 * WORK });
    expect(whole.made).toBe(60);
    expect(whole.units).toEqual({ skill: 5, nationSkill: 3, practice: 0 });
    expect(whole.toolUnits).toBe(2);

    const range = experienceTotals({ ...worked, fromTick: TICKS[0] ?? 0 });
    expect(range.earned).toEqual({ worked: 13 * WORK, raised: 2 * WORK });
    expect(range.made).toBe(50);
  });

  it('sums every key of a source for the chart', () => {
    expect(unitSeries(worked.history)).toEqual([
      { id: 'skill', values: [0, 5] },
      { id: 'nationSkill', values: [0, 3] },
      { id: 'practice', values: [0, 0] },
    ]);
  });
});

describe('the experience tab’s rows', () => {
  it('states what a trade earned, its goods’ gain and its people’s level', () => {
    const people = [skilled(1, JOINER.jobType, JOINER.typeId), seatPerson(2, { jobType: JOINER.jobType })];
    const row = rowsOf(worked, people).find((r) => r.track === JOINER.typeId);
    expect(row).toMatchObject({
      name: `job ${JOINER.jobType}`,
      people: [1, 2],
      earned: { worked: 6 * WORK, raised: 2 * WORK },
    });
    expect(row?.level).toEqual({
      percent: systems.experiencePercent(half) / 2,
      full: 100,
    });
    expect(row).toMatchObject({ mastered: 0 });
    expect(row?.goods).toEqual([
      {
        goodType: PLANK,
        made: 50,
        gain: 8,
        nationSkill: 3,
        practice: 0,
        tools: 2,
        nation: 1,
        house: 5,
        goldenAge: 4,
      },
      {
        goodType: TILE,
        made: 10,
        gain: 0,
        nationSkill: 0,
        practice: 0,
        tools: 0,
        nation: 0,
        house: 0,
        goldenAge: 0,
      },
    ]);
  });

  it('lists a trade that earned with nobody left in it, without a level, and no trade nobody works', () => {
    const rows = rowsOf(worked, []);
    expect(rows.map((r) => r.track).sort((a, b) => a - b)).toEqual([JOINER.typeId, CARRIER.typeId]);
    expect(rows.find((r) => r.track === CARRIER.typeId)).toMatchObject({ level: null, gives: [] });
  });

  it('tells what the mean level gives in a trade that makes nothing', () => {
    const people = [skilled(1, CARRIER.jobType, CARRIER.typeId), seatPerson(2, { jobType: CARRIER.jobType })];
    const row = rowsOf(worked, people).find((r) => r.track === CARRIER.typeId);
    const percent = Math.round(systems.experiencePercent(half) / 2);
    expect(row?.gives).toEqual([formatMessage(messages().hud.experienceGain.pairs, { pct: percent })]);
  });

  it('names a collector’s row by its material and counts those who have worked it', () => {
    const cut = stats({
      skillWorked: [[WOOD.typeId, [0, WORK]]],
      paceWorth: [[WOOD.typeId, [0, 30]]],
      paceSpent: [[WOOD.typeId, [0, 24]]],
    });
    const people = [skilled(1, WOOD.jobType, WOOD.typeId), seatPerson(2, { jobType: WOOD.jobType })];
    const [row] = rowsOf(cut, people).filter((r) => r.track === WOOD.typeId);
    expect(row).toMatchObject({ name: `job ${WOOD.jobType}: good ${WOOD.goodTypes[0]}`, people: [1] });
    expect(row?.faster).toBeCloseTo(0.25);
  });

  it('counts those of a trade at the full percent, whatever others learned of it', () => {
    const master = seatPerson(1, {
      jobType: JOINER.jobType,
      skill: new Map([[JOINER.typeId, systems.EXPERIENCE_MASTERY_XP]]),
    });
    const people = [master, skilled(2, BUILDER.jobType, JOINER.typeId)];
    const row = rowsOf(worked, people).find((r) => r.track === JOINER.typeId);
    expect(row).toMatchObject({ people: [1], mastered: 1 });
  });

  it('counts a nation’s craftsman as a master only at the most his nation reads', () => {
    const [nation] = content.tribes;
    if (nation === undefined) throw new Error('the sandbox lacks a tribe');
    const raised = withNationTraits(content, nation.typeId, {
      experienceMaxPct: { [JOINER.jobType]: RAISED_MAX_PCT },
    });
    const rowAt = (xp: number) => {
      const joiner = seatPerson(1, {
        jobType: JOINER.jobType,
        tribe: nation.typeId,
        skill: new Map([[JOINER.typeId, xp]]),
      });
      return experienceRows(worked, null, raised, [joiner], null, naming).find(
        (row) => row.track === JOINER.typeId,
      );
    };
    const nearly = rowAt(systems.EXPERIENCE_MASTERY_XP - 1);
    expect(nearly?.level?.percent).toBeGreaterThan(100);
    expect(nearly?.mastered).toBe(0);
    expect(rowAt(systems.EXPERIENCE_MASTERY_XP)).toMatchObject({
      level: { percent: RAISED_MAX_PCT, full: RAISED_MAX_PCT },
      mastered: 1,
    });
  });

  it('opens a trade onto its goods and the buildings it earned in, by their shares', () => {
    const workshop = (entity: number, stage: 'site' | 'standing', works: number) => ({
      entity: entity as Entity,
      buildingType: WORKSHOP_TYPE,
      stage,
      finishedTick: 0,
      standingSince: 0,
      refills: false,
      staffed: 1,
      posts: 1,
      home: false,
      idle: null,
      output: [],
      skill: [{ track: JOINER.typeId, recent: [], total: works * WORK }],
    });
    const view: PlayerBuildingsView = {
      player: 0,
      tick: TICKS[1] ?? 0,
      windows: [],
      buildings: [workshop(SITE, 'site', 1), workshop(WORKSHOP, 'standing', 3)],
    };
    const rows = rowsOf(worked, [skilled(1, JOINER.jobType, JOINER.typeId, { workplace: WORKSHOP })], view);
    const lines = experienceLines(rows, new Set([JOINER.typeId])).filter(
      (l) => l.row.track === JOINER.typeId,
    );
    expect(lines.map((l) => l.line)).toEqual(['track', 'good', 'good', 'building', 'building']);
    // Finished buildings are numbered before sites, as the buildings section numbers them.
    const label = `building ${WORKSHOP_TYPE}`;
    expect(lines.slice(-2)).toMatchObject([
      { building: { id: WORKSHOP, name: `${label}, ${numbered(1)}`, people: [1], share: 0.75 } },
      { building: { id: SITE, name: `${label}, ${numbered(2)}`, people: [], share: 0.25 } },
    ]);
  });
});
