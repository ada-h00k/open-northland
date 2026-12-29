import { compareLabels, formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { GLYPH } from '@open-northland/ui/icons';
import { element, setClass, setHidden, setStyleVar, setTip, write } from '@open-northland/ui/parts/dom';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { createTableGrid, type GridColumn, type TableGrid } from '@open-northland/ui/parts/table-grid';
import type { GridSort } from '@open-northland/ui/parts/table-grid-model';
import { formatTradePoints } from '../../../experience-gain.js';
import { writeMeter } from '../../meter.js';
import { PERCENT, percentOf } from '../../percent.js';
import { BUTTON_TRACK, roundButtonCell, showOnMapCell } from '../../round-cell.js';
import type { StatisticsNaming } from '../../tab.js';
import { goodName } from '../buildings/table.js';
import { NO_FIGURE } from '../economy/format.js';
import {
  type ExperienceLine,
  type ExperienceRow,
  type GoodGain,
  POINT_SOURCES,
  rowOpens,
  SOURCE_LAYER,
  splitTotal,
  trackKey,
  unitGain,
} from './model.js';

export const DEFAULT_EXPERIENCE_SORT: GridSort = { column: 'points', descending: true };

/** Design px of a product's icon, and how many show before the rest go to the tooltip. */
const GOOD_ICON_PX = 18;
const GOODS_SHOWN = 2;
/** Decimals of a unit figure. */
const UNIT_DIGITS = 1;

const ROW_CLASS = {
  open: 'on-stats-exp__track--open',
  track: 'on-stats-exp__track',
  member: 'on-stats-exp__member',
} as const;

export interface ExperienceTableDeps {
  readonly naming: StatisticsNaming;
  readonly onActivate: (line: ExperienceLine, event: MouseEvent | KeyboardEvent) => void;
  readonly onExpand: (line: ExperienceLine) => void;
}

/** Compare two lines by their tracks, so what a track opens onto keeps under it whatever the sort. */
const byRow =
  (value: (row: ExperienceRow) => number) =>
  (a: ExperienceLine, b: ExperienceLine): number =>
    value(a.row) - value(b.row);

export const formatPoints = (points: number): string => formatNumber(Math.round(points));

const formatUnits = (units: number): string => formatNumber(units, UNIT_DIGITS);

function gainText(goods: readonly GoodGain[]): string {
  const { gain, share } = unitGain(goods);
  return formatMessage(messages().hud.statisticsExperience.gainUnits, {
    gain: formatUnits(gain),
    percent: formatNumber(percentOf(share)),
  });
}

/** Each good on its own line, then what the nation's points above 100 percent and the school had in it, and
 *  what the tools, the nation's flat tenths and a golden age gave beside it. */
function gainTip(naming: StatisticsNaming, goods: readonly GoodGain[]): string {
  const copy = messages().hud.statisticsExperience;
  const lines = goods.map((good) =>
    formatMessage(copy.goodLine, {
      good: goodName(naming, good.goodType),
      made: formatUnits(good.made),
      gain: formatUnits(good.gain),
    }),
  );
  const line = (template: string, of: (good: GoodGain) => number): void => {
    const gain = goods.reduce((sum, good) => sum + of(good), 0);
    if (gain > 0) lines.push(formatMessage(template, { gain: formatUnits(gain) }));
  };
  line(copy.gainNationSkill, (good) => good.nationSkill);
  line(copy.gainPractice, (good) => good.practice);
  line(copy.gainTools, (good) => good.tools);
  line(copy.gainNation, (good) => good.nation);
  line(copy.gainGoldenAge, (good) => good.goldenAge);
  return lines.join('\n');
}

const fasterText = (share: number): string =>
  formatMessage(messages().hud.statisticsExperience.faster, { percent: formatNumber(percentOf(share)) });

/** The gain cell: what the experience gave over the range, extra units with their goods' icons or a faster pace,
 *  or for a trade that makes nothing what its present level gives. */
function writeGain(naming: StatisticsNaming, line: ExperienceLine, cell: HTMLElement): void {
  const copy = messages().hud.statisticsExperience;
  let icons = cell.querySelector<HTMLElement>('.on-stats-exp__icons');
  let words = cell.querySelector<HTMLElement>('.on-stats-exp__gain');
  if (icons === null || words === null) {
    icons = element('span', 'on-stats-exp__icons');
    words = element('span', 'on-stats-exp__gain');
    cell.replaceChildren(icons, words);
  }
  const goods = line.line === 'track' ? line.row.goods : line.line === 'good' ? [line.good] : [];
  writeIcons(naming, icons, line.line === 'track' ? goods : []);
  let text = '';
  let tip = '';
  let muted = false;
  if (goods.length > 0) {
    text = gainText(goods);
    tip = gainTip(naming, goods);
    const faster = line.line === 'track' ? percentOf(line.row.faster ?? 0) : 0;
    if (faster > 0) tip += `\n${formatMessage(copy.fasterToo, { percent: formatNumber(faster) })}`;
  } else if (line.line === 'track') {
    const { faster, gives } = line.row;
    const [main] = gives;
    if (faster !== null) {
      muted = percentOf(faster) <= 0;
      text = fasterText(faster);
      tip = copy.fasterTip;
    } else {
      muted = main === undefined;
      text = main ?? NO_FIGURE;
      tip = main === undefined ? '' : [copy.levelTip, ...gives].join('\n');
    }
  }
  write(words, text);
  setClass(words, 'on-stats-exp__gain--muted', muted);
  setTip(cell, tip);
}

function writeIcons(naming: StatisticsNaming, holder: HTMLElement, goods: readonly GoodGain[]): void {
  const shown = goods.slice(0, GOODS_SHOWN).map((good) => good.goodType);
  const key = shown.join(',');
  setHidden(holder, shown.length === 0);
  if (holder.dataset.goods === key) return;
  holder.dataset.goods = key;
  holder.replaceChildren(
    ...shown.map((goodType) => {
      const icon = element('span', 'on-stats-icon', goodIconMarkup(GOOD_ICON_PX));
      const frame = icon.querySelector('.on-good__frame');
      const id = naming.goodIdOf(goodType);
      if (id !== undefined && frame instanceof HTMLElement) naming.paintGood?.(frame, id, GOOD_ICON_PX);
      return icon;
    }),
  );
}

/** The points cell: the mean points of the trade's people with a bar of their way to full experience, and in its
 *  tooltip what the whole trade gained over the range by source. A building has its share of its trade's points,
 *  and a good, which earns none, all its units made. */
function writePoints(line: ExperienceLine, cell: HTMLElement): void {
  const copy = messages().hud.statisticsExperience;
  let bar = cell.querySelector<HTMLElement>('.on-stats-exp__bar');
  let value = cell.querySelector<HTMLElement>('.on-stats-exp__points');
  if (bar === null || value === null) {
    bar = element('span', 'on-stats-exp__bar');
    bar.append(element('span', `on-stats-split__part on-chart__swatch--layer-${SOURCE_LAYER.worked}`));
    value = element('span', 'on-stats-exp__points');
    cell.replaceChildren(bar, value);
  }
  setHidden(bar, line.line !== 'track');
  const part = bar.firstElementChild;
  if (line.line === 'track' && part instanceof HTMLElement) {
    const share = ((line.row.level?.points ?? 0) / systems.EXPERIENCE_MASTERY_POINTS) * PERCENT;
    setStyleVar(part, '--share', `${share.toFixed(1)}%`);
  }
  write(value, pointsText(line));
  if (line.line !== 'track') {
    const shared = line.line === 'building' && line.building.share !== null;
    setTip(cell, line.line === 'good' ? copy.madeTip : shared ? copy.buildingShareTip : '');
    return;
  }
  const { points } = line.row;
  const gained = splitTotal(points);
  setTip(
    cell,
    gained <= 0
      ? ''
      : [
          formatMessage(copy.gainedInRange, { points: formatPoints(gained) }),
          ...POINT_SOURCES.filter((source) => points[source] > 0).map((source) =>
            formatMessage(copy.sourceLine, {
              source: copy.sources[source],
              points: formatPoints(points[source]),
            }),
          ),
        ].join('\n'),
  );
}

function pointsText(line: ExperienceLine): string {
  if (line.line === 'good') {
    return formatMessage(messages().hud.statisticsExperience.made, { units: formatUnits(line.good.made) });
  }
  if (line.line === 'track')
    return line.row.level === null ? NO_FIGURE : formatTradePoints(line.row.level.points);
  const { share } = line.building;
  if (share === null) return NO_FIGURE;
  return formatMessage(messages().hud.statisticsExperience.buildingShare, {
    percent: formatNumber(percentOf(share)),
  });
}

/** The level cell: the mean percent, a bar of its share of the most, and in its tooltip those at the most. */
function writeLevel(line: ExperienceLine, cell: HTMLElement): void {
  const copy = messages().hud.statisticsExperience;
  const level =
    line.line === 'good' ? undefined : (line.line === 'building' ? line.building : line.row).level;
  if (level === undefined) writeMeter(cell, null, '');
  else if (level === null) writeMeter(cell, null, NO_FIGURE);
  else writeMeter(cell, level.percent / level.full, `${formatNumber(Math.round(level.percent))}%`);
  const mastered = line.line === 'track' ? line.row.mastered : 0;
  setTip(cell, mastered > 0 ? formatMessage(copy.mastered, { count: formatNumber(mastered) }) : '');
}

function nameOf(naming: StatisticsNaming, line: ExperienceLine): string {
  if (line.line === 'track') return line.row.name;
  return line.line === 'good' ? goodName(naming, line.good.goodType) : line.building.name;
}

export function createExperienceTable(deps: ExperienceTableDeps): TableGrid<ExperienceLine, string> {
  const copy = messages().hud.statisticsExperience;
  const peopleOf = (line: ExperienceLine): number | null =>
    line.line === 'good' ? null : (line.line === 'building' ? line.building : line.row).people.length;
  const columns: GridColumn<ExperienceLine>[] = [
    {
      id: 'name',
      label: copy.columns.name,
      tip: copy.tips.name,
      track: 'minmax(130px, 1.1fr)',
      truncate: true,
      text: (line) => nameOf(deps.naming, line),
      compare: (a, b) => compareLabels()(a.row.name, b.row.name) || a.row.track - b.row.track,
    },
    {
      id: 'people',
      label: copy.columns.people,
      tip: copy.tips.people,
      track: '56px',
      numeric: true,
      opensDescending: true,
      text: (line) => {
        const count = peopleOf(line);
        return count === null ? '' : formatNumber(count);
      },
      compare: byRow((row) => row.people.length),
    },
    {
      id: 'level',
      label: copy.columns.level,
      tip: copy.tips.level,
      track: 'minmax(100px, 0.7fr)',
      opensDescending: true,
      compare: byRow((row) => row.level?.percent ?? -1),
      render: writeLevel,
    },
    {
      id: 'points',
      label: copy.columns.points,
      tip: formatMessage(copy.tips.points, { full: formatNumber(systems.EXPERIENCE_MASTERY_POINTS) }),
      track: 'minmax(120px, 1fr)',
      opensDescending: true,
      compare: byRow((row) => row.level?.points ?? -1),
      render: writePoints,
    },
    {
      id: 'gain',
      label: copy.columns.gain,
      tip: copy.tips.gain,
      track: 'minmax(150px, 1.1fr)',
      opensDescending: true,
      compare: byRow((row) => (row.goods.length > 0 ? 1 + unitGain(row.goods).gain : (row.faster ?? -1))),
      render: (line, cell) => writeGain(deps.naming, line, cell),
    },
    {
      id: 'open',
      label: '',
      track: BUTTON_TRACK,
      render: (line, cell) =>
        roundButtonCell(cell, GLYPH.down, copy.open, line.line !== 'track' || !rowOpens(line.row)),
    },
    {
      id: 'go',
      label: '',
      track: BUTTON_TRACK,
      render: (line, cell) => showOnMapCell(cell, copy.show, line.line !== 'building'),
    },
  ];
  return createTableGrid<ExperienceLine, string>({
    label: copy.table,
    columns,
    keyOf: (line) => line.key,
    sort: DEFAULT_EXPERIENCE_SORT,
    under: (line) => (line.line === 'track' ? null : trackKey(line.row.track)),
    empty: copy.none,
    rowClass: (line) => {
      if (line.line !== 'track') return ROW_CLASS.member;
      return line.open ? ROW_CLASS.open : ROW_CLASS.track;
    },
    onActivate: deps.onActivate,
    expanded: (line) => (line.line === 'track' && rowOpens(line.row) ? line.open : null),
    onExpand: deps.onExpand,
  });
}
