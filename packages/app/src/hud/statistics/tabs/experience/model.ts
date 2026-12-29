import type { ContentSet, HumanJobExperienceType } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import {
  components,
  type PlayerBuildingsView,
  type PlayerHistoryView,
  systems,
  TICKS_PER_MINUTE,
} from '@open-northland/sim';
import { experienceGainLines } from '../../../experience-gain.js';
import { PERCENT } from '../../percent.js';
import type { SeatStatistics, StatisticsRange } from '../../reads.js';
import type { SeatPerson } from '../../seat-people.js';
import type { StatisticsNaming } from '../../tab.js';
import { byNumber, RATE_LEAST_MINUTES, rangeRead } from '../buildings/report.js';
import { goodName } from '../buildings/table.js';

/** What the experience tab draws the range's figures from. */
export type ExperienceStats = Pick<SeatStatistics, 'fromTick' | 'history'>;

/** Where skill comes from, as the bar and the chart stack it: work and the parchment. */
export const POINT_SOURCES = ['worked', 'raised'] as const;
export type PointSource = (typeof POINT_SOURCES)[number];
/** What experience gives extra units by: the skill earned, the nation's points above 100 percent and school
 *  practice. */
export const UNIT_SOURCES = ['skill', 'nationSkill', 'practice'] as const;
export type UnitSource = (typeof UNIT_SOURCES)[number];

/** Each source's place in the chart's palette, no two sources in one. */
export const SOURCE_LAYER: Readonly<Record<PointSource | UnitSource, number>> = {
  worked: 0,
  skill: 0,
  nationSkill: 1,
  raised: 2,
  practice: 3,
};

export type Split<K extends string> = Readonly<Record<K, number>>;

const POINT_FLOWS: Readonly<Record<PointSource, components.ExperienceFlow>> = {
  worked: 'skillWorked',
  raised: 'skillRaised',
};
const UNIT_FLOWS: Readonly<Record<UnitSource, components.ExperienceFlow>> = {
  skill: 'unitsSkill',
  nationSkill: 'unitsNationSkill',
  practice: 'unitsPractice',
};

const POINT_XP = systems.EXPERIENCE_XP_PER_POINT;
const UNIT_TENTHS = systems.OUTPUT_TENTHS_PER_UNIT;

/** A cumulative counter's growth over the view: from its first sample, or from the game's start when the
 *  view starts there. */
function grown(stats: ExperienceStats, series: readonly number[] | undefined): number {
  return (series?.at(-1) ?? 0) - (stats.fromTick === 0 ? 0 : (series?.[0] ?? 0));
}

/** `flow`'s growth over the view, every key summed. */
function flowGrown(stats: ExperienceStats, flow: components.ExperienceFlow): number {
  let sum = 0;
  for (const series of stats.history[flow].values()) sum += grown(stats, series);
  return sum;
}

function splitOf<K extends string>(sources: readonly K[], value: (source: K) => number): Split<K> {
  return Object.fromEntries(sources.map((source) => [source, value(source)])) as Record<K, number>;
}

export function splitTotal<K extends string>(split: Split<K>): number {
  return Object.values<number>(split).reduce((sum, value) => sum + value, 0);
}

export interface ExperienceTotals {
  /** Points people gained over the view by source, as their work counts them. */
  readonly points: Split<PointSource>;
  /** Points per minute; null for a view too short to read. */
  readonly pointsPerMinute: number | null;
  /** Units the work made, every bonus included, and those of them its experience gave by source. */
  readonly made: number;
  readonly units: Split<UnitSource>;
  /** Of {@link made}, what the workers' tools gave beside them. */
  readonly toolUnits: number;
}

/** The game minutes the view's samples span. */
function minutesOf({ fromTick, history }: ExperienceStats): number {
  const last = history.ticks.at(-1) ?? 0;
  return (last - (fromTick === 0 ? 0 : (history.ticks[0] ?? last))) / TICKS_PER_MINUTE;
}

export function experienceTotals(stats: ExperienceStats): ExperienceTotals {
  const points = splitOf(POINT_SOURCES, (source) => flowGrown(stats, POINT_FLOWS[source]) / POINT_XP);
  const minutes = minutesOf(stats);
  const units = splitOf(UNIT_SOURCES, (source) => flowGrown(stats, UNIT_FLOWS[source]) / UNIT_TENTHS);
  const toolUnits = flowGrown(stats, 'unitsTool') / UNIT_TENTHS;
  return {
    points,
    pointsPerMinute: minutes < RATE_LEAST_MINUTES ? null : splitTotal(points) / minutes,
    made:
      (flowGrown(stats, 'unitsBase') + flowGrown(stats, 'unitsNation') + flowGrown(stats, 'unitsGoldenAge')) /
        UNIT_TENTHS +
      splitTotal(units) +
      toolUnits,
    units,
    toolUnits,
  };
}

/** Each source's cumulative count at every sample, every key summed, for the chart. */
export function sourceSeries(
  history: PlayerHistoryView,
  of: 'points' | 'units',
): readonly { readonly id: PointSource | UnitSource; readonly values: readonly number[] }[] {
  const summed = (flow: components.ExperienceFlow, scale: number): number[] => {
    const sums = history.ticks.map(() => 0);
    for (const series of history[flow].values()) {
      for (const [at, value] of series.entries()) sums[at] = (sums[at] ?? 0) + value / scale;
    }
    return sums;
  };
  if (of === 'points') {
    return POINT_SOURCES.map((id) => ({ id, values: summed(POINT_FLOWS[id], POINT_XP) }));
  }
  return UNIT_SOURCES.map((id) => ({ id, values: summed(UNIT_FLOWS[id], UNIT_TENTHS) }));
}

/** What a good's work gave over the view. */
export interface GoodGain {
  readonly goodType: number;
  /** Units made, every bonus included. */
  readonly made: number;
  /** Of {@link made}, what the workers' experience gave, their nation's points above 100 percent and practice
   *  included. */
  readonly gain: number;
  /** Of {@link gain}, the nation's points above 100 percent and the practice. */
  readonly nationSkill: number;
  readonly practice: number;
  /** Of {@link made}, what came beside {@link gain}: the workers' tools, their nation's flat tenths, and a
   *  golden age. */
  readonly tools: number;
  readonly nation: number;
  readonly goldenAge: number;
}

export interface ExperienceRow {
  /** The experience track. */
  readonly track: number;
  readonly name: string;
  /** Those who work it now: the trade's people, or for one of a trade's several materials those of them
   *  who have worked it. Ascending by id. */
  readonly people: readonly number[];
  /** Their mean experience; null with nobody. */
  readonly level: ExperienceLevel | null;
  /** How many of them read the most their nation does, past which experience gives no more. */
  readonly mastered: number;
  /** The points the whole trade gained over the view. */
  readonly points: Split<PointSource>;
  /** What the mean experience gives, its main effect first; empty with nobody. */
  readonly gives: readonly string[];
  /** The goods it made over the view, the most first. */
  readonly goods: readonly GoodGain[];
  /** How much faster than a novice its stroke-counted work went, as a share; null for no such work. */
  readonly faster: number | null;
  readonly buildings: readonly ExperienceBuilding[];
}

/** The mean experience of some people in percent, and of its most: a nation may read more than 100; and in
 *  points, none past full experience. */
export interface ExperienceLevel {
  readonly percent: number;
  readonly full: number;
  readonly points: number;
}

/** A building where a trade works or has worked. */
export interface ExperienceBuilding {
  readonly id: number;
  readonly name: string;
  readonly people: readonly number[];
  readonly level: ExperienceLevel | null;
  /** Its share of the points the trade gained over the range in the buildings that stand, 0..1; null for a
   *  trade that gained none in them. */
  readonly share: number | null;
}

/** The percent `person`'s skill reads on `track`, as his own panel shows it. */
function levelOn(content: ContentSet, person: SeatPerson, track: HumanJobExperienceType): number {
  return systems.experiencePercentWithPractice(
    person.skill.get(track.typeId) ?? 0,
    person.practicePct.get(track.jobType) ?? 0,
    mostOn(content, person, track),
  );
}

/** The most `person`'s nation reads on `track`, in percent. */
function mostOn(content: ContentSet, person: SeatPerson, track: HumanJobExperienceType): number {
  return person.tribe === null ? PERCENT : systems.experienceMaxPctOf(content, person.tribe, track.jobType);
}

/** The points `person`'s skill on `track` holds, as his own panel shows them. */
function pointsOn(person: SeatPerson, track: HumanJobExperienceType): number {
  return Math.min(person.skill.get(track.typeId) ?? 0, systems.EXPERIENCE_MASTERY_XP) / POINT_XP;
}

function meanLevel(
  content: ContentSet,
  track: HumanJobExperienceType,
  people: readonly SeatPerson[],
): ExperienceLevel | null {
  if (people.length === 0) return null;
  const mean = (of: (person: SeatPerson) => number): number =>
    people.reduce((sum, person) => sum + of(person), 0) / people.length;
  return {
    percent: mean((person) => levelOn(content, person, track)),
    full: mean((person) => mostOn(content, person, track)),
    points: mean((person) => pointsOn(person, track)),
  };
}

function goodsOf(stats: ExperienceStats, track: number): GoodGain[] {
  const at = (flow: components.ExperienceFlow, key: number): number =>
    grown(stats, stats.history[flow].get(key)) / UNIT_TENTHS;
  const goods: GoodGain[] = [];
  for (const key of stats.history.unitsBase.keys()) {
    const work = components.workGoodOf(key);
    if (work.track !== track) continue;
    const base = at('unitsBase', key);
    const nationSkill = at('unitsNationSkill', key);
    const practice = at('unitsPractice', key);
    if (base > 0) {
      const gain = at('unitsSkill', key) + nationSkill + practice;
      const tools = at('unitsTool', key);
      const nation = at('unitsNation', key);
      const goldenAge = at('unitsGoldenAge', key);
      const made = base + gain + tools + nation + goldenAge;
      goods.push({ goodType: work.goodType, made, gain, nationSkill, practice, tools, nation, goldenAge });
    }
  }
  return goods.sort((a, b) => b.made - a.made || a.goodType - b.goodType);
}

function fasterOf(stats: ExperienceStats, track: number): number | null {
  const spent = grown(stats, stats.history.paceSpent.get(track));
  return spent <= 0 ? null : grown(stats, stats.history.paceWorth.get(track)) / spent - 1;
}

/** Each building's name as the buildings section gives it, a type's several numbered. */
function buildingNames(
  view: PlayerBuildingsView,
  naming: StatisticsNaming,
): ReadonlyMap<PlayerBuildingsView['buildings'][number], string> {
  const ofType = new Map<number, PlayerBuildingsView['buildings'][number][]>();
  for (const report of [...view.buildings].sort(byNumber)) {
    const reports = ofType.get(report.buildingType);
    if (reports === undefined) ofType.set(report.buildingType, [report]);
    else reports.push(report);
  }
  const copy = messages().hud.statisticsBuildings;
  const names = new Map<PlayerBuildingsView['buildings'][number], string>();
  for (const [type, reports] of ofType) {
    const label = naming.buildingLabel(type) ?? `#${type}`;
    for (const [index, report] of reports.entries()) {
      const number = formatMessage(copy.member, { number: formatNumber(index + 1) });
      names.set(report, reports.length > 1 ? `${label}, ${number}` : label);
    }
  }
  return names;
}

/** `people` by the job or building `keyOf` names, each list in their order; those without one left out. */
function grouped(
  people: readonly SeatPerson[],
  keyOf: (person: SeatPerson) => number | null,
): ReadonlyMap<number, readonly SeatPerson[]> {
  const groups = new Map<number, SeatPerson[]>();
  for (const person of people) {
    const key = keyOf(person);
    if (key === null) continue;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [person]);
    else group.push(person);
  }
  return groups;
}

/** The buildings `track` earned in over the range or whose people hold its trade now, the most first. The
 *  read's windows reach a little further back than the view's samples, so they give shares, no points. */
function buildingsOf(
  content: ContentSet,
  track: HumanJobExperienceType,
  people: readonly SeatPerson[],
  view: PlayerBuildingsView,
  names: ReturnType<typeof buildingNames>,
  range: StatisticsRange,
): ExperienceBuilding[] {
  const window = rangeRead(view, range);
  const crews = grouped(people, (person) => person.workplace);
  const worked = view.buildings.map((report) => {
    const skill = report.skill.find((entry) => entry.track === track.typeId);
    const xp = window === null ? 0 : window.at === null ? skill?.total : skill?.recent[window.at];
    return { report, xp: xp ?? 0, crew: crews.get(report.entity) ?? [] };
  });
  const all = worked.reduce((sum, { xp }) => sum + xp, 0);
  return worked
    .filter(({ xp, crew }) => xp > 0 || crew.length > 0)
    .sort((a, b) => b.xp - a.xp || a.report.entity - b.report.entity)
    .map(({ report, xp, crew }) => ({
      id: report.entity,
      name: names.get(report) ?? '',
      people: crew.map((person) => person.id),
      level: meanLevel(content, track, crew),
      share: all > 0 ? xp / all : null,
    }));
}

/** The tab's rows: every civilian experience track the seat's people earned on over the view or work in
 *  now. A trade that gathers several materials has a row for each. */
export function experienceRows(
  stats: ExperienceStats,
  range: StatisticsRange,
  content: ContentSet,
  people: readonly SeatPerson[],
  buildings: PlayerBuildingsView | null,
  naming: StatisticsNaming,
): ExperienceRow[] {
  const trades = grouped(
    people.filter((person) => person.kind === 'worker'),
    (person) => person.jobType,
  );
  const names = buildings === null ? null : buildingNames(buildings, naming);
  const rows: ExperienceRow[] = [];
  for (const track of content.jobExperience) {
    const ofMaterial = track.goodTypes.length > 0;
    const trade = trades.get(track.jobType) ?? [];
    const working = ofMaterial ? trade.filter((person) => person.skill.has(track.typeId)) : trade;
    const points = splitOf(
      POINT_SOURCES,
      (source) => grown(stats, stats.history[POINT_FLOWS[source]].get(track.typeId)) / POINT_XP,
    );
    if (splitTotal(points) <= 0 && (working.length === 0 || severalTracks(content, track))) continue;
    const level = meanLevel(content, track, working);
    // A seat's people may be of several nations: the reading of the first stands for all.
    const tribe = content.tribes.find((row) => row.typeId === working[0]?.tribe);
    rows.push({
      track: track.typeId,
      name: trackName(track, naming),
      people: working.map((person) => person.id),
      level,
      mastered: working.filter((person) => levelOn(content, person, track) >= mostOn(content, person, track))
        .length,
      points,
      gives: level === null ? [] : experienceGainLines(track, tribe, level.percent, content.buildings),
      goods: goodsOf(stats, track.typeId),
      faster: fasterOf(stats, track.typeId),
      buildings:
        buildings === null || names === null
          ? []
          : buildingsOf(content, track, working, buildings, names, range),
    });
  }
  return rows;
}

/** Whether `track`'s trade trains others beside it, so its own row says nothing until it earns. */
function severalTracks(content: ContentSet, track: HumanJobExperienceType): boolean {
  return content.jobExperience.some((other) => other !== track && other.jobType === track.jobType);
}

/** A track by its trade, and by its material where the trade trains one track per material. */
function trackName(track: HumanJobExperienceType, naming: StatisticsNaming): string {
  const trade = naming.jobLabel(track.jobType) ?? track.id;
  const [material] = track.goodTypes;
  if (material === undefined) return trade;
  return `${trade}: ${goodName(naming, material)}`;
}

/** A table line: a track, or under an open one its goods and its buildings. */
export type ExperienceLine =
  | { readonly line: 'track'; readonly key: string; readonly row: ExperienceRow; readonly open: boolean }
  | { readonly line: 'good'; readonly key: string; readonly row: ExperienceRow; readonly good: GoodGain }
  | {
      readonly line: 'building';
      readonly key: string;
      readonly row: ExperienceRow;
      readonly building: ExperienceBuilding;
    };

export const trackKey = (track: number): string => `t${track}`;

export function rowOpens(row: ExperienceRow): boolean {
  return row.goods.length + row.buildings.length > 0;
}

export function experienceLines(rows: readonly ExperienceRow[], open: ReadonlySet<number>): ExperienceLine[] {
  return rows.flatMap((row) => {
    const isOpen = open.has(row.track) && rowOpens(row);
    const own: ExperienceLine = { line: 'track', key: trackKey(row.track), row, open: isOpen };
    if (!isOpen) return [own];
    return [
      own,
      ...row.goods.map(
        (good): ExperienceLine => ({ line: 'good', key: `${own.key}g${good.goodType}`, row, good }),
      ),
      ...row.buildings.map(
        (building): ExperienceLine => ({ line: 'building', key: `${own.key}b${building.id}`, row, building }),
      ),
    ];
  });
}

/** What a row's goods gained together, in units and as a share of all that was made of them. */
export function unitGain(goods: readonly GoodGain[]): { readonly gain: number; readonly share: number } {
  const made = goods.reduce((sum, good) => sum + good.made, 0);
  const gain = goods.reduce((sum, good) => sum + good.gain, 0);
  return { gain, share: made > 0 ? gain / made : 0 };
}
