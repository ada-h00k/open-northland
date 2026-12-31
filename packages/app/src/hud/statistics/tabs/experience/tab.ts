import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { diag } from '@open-northland/platform/log';
import type { PlayerBuildingsView } from '@open-northland/sim';
import { element, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { gestureOf } from '../../../dom/residents-window.js';
import { createChartSection } from '../../chart-section.js';
import { percentOf } from '../../percent.js';
import { ROUND_CELL_CLASS } from '../../round-cell.js';
import type { SeatPerson } from '../../seat-people.js';
import {
  liveReadDue,
  NEVER_READ,
  type StatisticsTab,
  type StatisticsTabFactory,
  type StatisticsUpdate,
} from '../../tab.js';
import { watchTabSize } from '../../tab-size.js';
import { perMinute } from '../economy/rows.js';
import {
  EARNED_SOURCES,
  type ExperienceLine,
  experienceLines,
  experienceRows,
  experienceTotals,
  rowOpens,
  SOURCE_LAYER,
  splitTotal,
  UNIT_SOURCES,
  unitSeries,
} from './model.js';
import { createSplitRow } from './split-row.js';
import { createExperienceTable } from './table.js';
import './experience.css';

/** The chart's share of the tab's height: the table under it carries the answers. */
const CHART_SHARE = 0.24;
/** Decimals of a per-minute figure and of a count of units. */
const RATE_DIGITS = 1;

const oneDecimal = (value: number): string => formatNumber(value, RATE_DIGITS);

/** The experience section: where the seat's people have their experience from, what it gave, and the
 *  same by trade, each opening onto its goods and buildings. Fight experience stands in the military
 *  section. */
export const createExperienceTab: StatisticsTabFactory = (deps): StatisticsTab => {
  const copy = messages().hud.statisticsExperience;
  const root = element('div', 'on-stats-tab on-stats-exp');

  const toolFigure = element('span', 'on-stats-figure');
  const toolLabel = element('span', 'on-stats-figure__label');
  write(toolLabel, copy.tools);
  const toolUnits = element('b', '');
  toolFigure.append(toolLabel, toolUnits);
  setTip(toolFigure, copy.toolsTip);

  const earned = createSplitRow(EARNED_SOURCES, {
    title: copy.earned,
    tip: copy.earnedTip,
    sources: {
      worked: { label: copy.sources.worked, tip: copy.sourceTips.worked, always: true },
      practised: { label: copy.sources.practised, tip: copy.sourceTips.practised },
      raised: { label: copy.sources.raised, tip: copy.sourceTips.raised, always: true },
    },
  });
  const units = createSplitRow(UNIT_SOURCES, {
    title: copy.units,
    tip: copy.unitsTip,
    sources: {
      skill: { label: copy.sources.skill, tip: copy.sourceTips.skill, always: true },
      nationSkill: { label: copy.sources.nationSkill, tip: copy.sourceTips.nationSkill },
    },
    format: oneDecimal,
    aside: toolFigure,
  });
  const splits = element('div', 'on-stats-exp__splits');
  splits.append(earned.element, units.element);

  const section = createChartSection({
    title: copy.chart,
    chart: {
      kind: 'stack',
      flat: messages().hud.statisticsWindow.chartFlat,
      integer: false,
      format: oneDecimal,
      legend: 'none',
    },
    share: CHART_SHARE,
    pickRange: deps.pickRange,
  });
  /** The tracks the player opened. */
  const open = new Set<number>();
  const toggle = (track: number): void => {
    deps.cue('confirm');
    if (!open.delete(track)) open.add(track);
    drawTable();
  };
  const pick = (ids: readonly number[], event: MouseEvent | KeyboardEvent): void => {
    if (ids.length === 0) return;
    deps.cue('confirm');
    deps.select(ids, !(event instanceof MouseEvent) || gestureOf(event) === 'show');
  };
  const activate = (line: ExperienceLine, event: MouseEvent | KeyboardEvent): void => {
    if (line.line === 'building') {
      pick([line.building.id], event);
      return;
    }
    if (line.line === 'good') return;
    const onButton = event.target instanceof Element && event.target.closest(`.${ROUND_CELL_CLASS}`) !== null;
    if (rowOpens(line.row) && (onButton || line.row.people.length === 0)) toggle(line.row.track);
    else pick(line.row.people, event);
  };
  const table = createExperienceTable({
    naming: deps.naming,
    onActivate: activate,
    onExpand: (line) => toggle(line.row.track),
  });
  table.element.classList.add('on-stats-exp__table');
  root.append(splits, section.head, section.chart, table.element);

  let latest: StatisticsUpdate | null = null;
  let people: readonly SeatPerson[] = [];
  let buildings: PlayerBuildingsView | null = null;
  let liveAt = NEVER_READ;
  let reading = false;
  /** Bumped when the seat changes, so a buildings read in flight for the last seat is dropped. */
  let seatEpoch = 0;

  const drawChart = (): void => {
    if (latest === null) return;
    const { history, fromTick } = latest.stats;
    section.update(
      {
        ticks: history.ticks,
        series: unitSeries(history).map(({ id, values }) => ({
          id,
          label: copy.sources[id],
          layer: SOURCE_LAYER[id],
          values: perMinute(history.ticks, values, fromTick === 0),
        })),
        nowTick: latest.nowTick,
        rangeMinutes: latest.shown,
      },
      latest.shown,
      latest.nowTick,
    );
  };

  const drawTotals = (): void => {
    if (latest === null) return;
    const totals = experienceTotals(latest.stats);
    earned.update(totals.earned, '', '');
    const extra = splitTotal(totals.units);
    units.update(
      totals.units,
      formatMessage(copy.unitsTotal, { units: oneDecimal(extra) }),
      totals.made <= 0
        ? ''
        : formatMessage(copy.unitsShare, {
            percent: formatNumber(percentOf(extra / totals.made)),
            made: formatNumber(Math.round(totals.made)),
          }),
    );
    write(toolUnits, formatMessage(copy.unitsTotal, { units: oneDecimal(totals.toolUnits) }));
  };

  const drawTable = (): void => {
    if (latest === null) return;
    const rows = experienceRows(latest.stats, latest.shown, deps.content, people, buildings, deps.naming);
    table.update(experienceLines(rows, open));
  };

  /** Read the seat's buildings afresh, and its people once the answer lands a frame or more later, so the
   *  table is drawn once for both: one walk over each. */
  const readLive = (): void => {
    liveAt = deps.tick();
    if (reading) return;
    reading = true;
    const epoch = seatEpoch;
    deps
      .buildingsReport()
      .then((next) => {
        if (epoch !== seatEpoch) return;
        buildings = next;
        people = deps.people();
        drawTable();
      })
      .catch((error: unknown) => diag.warn('hud', `statistics experience read: ${String(error)}`))
      .finally(() => {
        reading = false;
        if (epoch !== seatEpoch) liveAt = NEVER_READ;
      });
  };

  const fitChart = (): void => section.fit(root.clientWidth, root.clientHeight);
  const endResize = watchTabSize(root, root, fitChart);

  return {
    element: root,
    update(update) {
      latest = update;
      if (liveReadDue(deps.tick(), liveAt)) {
        people = deps.people();
        readLive();
      }
      drawTotals();
      drawChart();
      drawTable();
      setHidden(splits, update.stats.history.ticks.length === 0);
    },
    show() {
      table.thaw();
      liveAt = NEVER_READ;
    },
    refresh() {
      if (liveReadDue(deps.tick(), liveAt)) readLive();
    },
    forget() {
      seatEpoch += 1;
      people = [];
      buildings = null;
      liveAt = NEVER_READ;
    },
    onKey: (event) => table.onKey(event),
    dispose() {
      endResize();
      section.dispose();
      root.remove();
    },
  };
};
