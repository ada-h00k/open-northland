import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { diag } from '@open-northland/platform/log';
import { type PlayerBuildingsView, systems } from '@open-northland/sim';
import { element, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { createSegmented } from '@open-northland/ui/parts/segmented';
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
import { perMinute } from '../economy/rows.js';
import {
  type ExperienceLine,
  experienceLines,
  experienceRows,
  experienceTotals,
  POINT_SOURCES,
  rowOpens,
  SOURCE_LAYER,
  sourceSeries,
  splitTotal,
  UNIT_SOURCES,
} from './model.js';
import { createSplitRow } from './split-row.js';
import { createExperienceTable, formatPoints } from './table.js';
import './experience.css';

/** The chart's share of the tab's height: the table under it carries the answers. */
const CHART_SHARE = 0.24;
/** Decimals of a per-minute figure and of a count of units. */
const RATE_DIGITS = 1;

/** What the chart draws: the points earned or the extra units, each a minute's worth by source. */
type ChartView = 'points' | 'units';
const CHART_VIEWS: readonly ChartView[] = ['points', 'units'];

const oneDecimal = (value: number): string => formatNumber(value, RATE_DIGITS);

/** The experience section: what the seat's people earned at work and from what, what it gave, and the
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

  const points = createSplitRow(POINT_SOURCES, {
    title: copy.earned,
    tip: formatMessage(copy.earnedTip, { full: formatNumber(systems.EXPERIENCE_MASTERY_POINTS) }),
    sources: {
      worked: { label: copy.sources.worked, tip: copy.sourceTips.worked, always: true },
      curve: { label: copy.sources.curve, tip: copy.sourceTips.curve },
      raised: { label: copy.sources.raised, tip: copy.sourceTips.raised, always: true },
    },
    format: formatPoints,
  });
  const units = createSplitRow(UNIT_SOURCES, {
    title: copy.units,
    tip: copy.unitsTip,
    sources: {
      skill: { label: copy.sources.skill, tip: copy.sourceTips.skill, always: true },
      curve: { label: copy.sources.curve, tip: copy.sourceTips.curveUnits },
      practice: { label: copy.sources.practice, tip: copy.sourceTips.practice },
    },
    format: oneDecimal,
    aside: toolFigure,
  });
  const splits = element('div', 'on-stats-exp__splits');
  splits.append(points.element, units.element);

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
  let chartView: ChartView = 'points';
  const views = createSegmented<ChartView>(CHART_VIEWS, copy.viewsLabel, (next) => {
    deps.cue('confirm');
    chartView = next;
    drawChart();
  });
  views.element.classList.add('on-segmented--auto', 'on-stats-switch');

  section.figures.append(views.element);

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
    views.update({ points: { label: copy.views.points }, units: { label: copy.views.units } }, chartView);
    if (latest === null) return;
    const { history, fromTick } = latest.stats;
    section.update(
      {
        ticks: history.ticks,
        series: sourceSeries(history, chartView).map(({ id, values }) => ({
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
    points.update(
      totals.points,
      formatMessage(copy.pointsTotal, { points: formatPoints(splitTotal(totals.points)) }),
      totals.pointsPerMinute === null
        ? ''
        : formatMessage(copy.perMinute, { rate: oneDecimal(totals.pointsPerMinute) }),
    );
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
    table.setMost(Math.max(0, ...rows.map((row) => splitTotal(row.points))));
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
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitChart);
  resize?.observe(root);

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
      resize?.disconnect();
      section.dispose();
      root.remove();
    },
  };
};
