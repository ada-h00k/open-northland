import { compareLabels, formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import { element, setClass, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { createTableGrid, type GridColumn, type TableGrid } from '@open-northland/ui/parts/table-grid';
import type { GridSort } from '@open-northland/ui/parts/table-grid-model';
import { writeMeter } from '../../meter.js';
import { percentOf } from '../../percent.js';
import { BUTTON_TRACK, roundButtonCell, showOnMapCell } from '../../round-cell.js';
import type { StatisticsNaming } from '../../tab.js';
import { goodName } from '../buildings/table.js';
import { NO_FIGURE } from '../economy/format.js';
import {
  EARNED_SOURCES,
  type ExperienceBuilding,
  type ExperienceLine,
  type ExperienceRow,
  type GoodGain,
  rowOpens,
  splitTotal,
  trackKey,
  unitGain,
} from './model.js';

export const DEFAULT_EXPERIENCE_SORT: GridSort = { column: 'level', descending: true };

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

const formatUnits = (units: number): string => formatNumber(units, UNIT_DIGITS);

function gainText(goods: readonly GoodGain[]): string {
  const { gain, share } = unitGain(goods);
  return formatMessage(messages().hud.statisticsExperience.gainUnits, {
    gain: formatUnits(gain),
    percent: formatNumber(percentOf(share)),
  });
}

/** Each good on its own line, then what the nation's own learning and the school had in it, and what the
 *  tools, the nation's flat tenths, the houses' own and a golden age gave beside it. */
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
  line(copy.gainHouse, (good) => good.house);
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

/** The level cell: the mean percent, a bar of its share of the most, and in its tooltip those at the most and
 *  where the trade had its experience of the range from. A building tells its share of that, and a good, which
 *  has no level, all its units made. */
function writeLevel(line: ExperienceLine, cell: HTMLElement): void {
  const copy = messages().hud.statisticsExperience;
  if (line.line === 'good') {
    writeMeter(cell, null, formatMessage(copy.made, { units: formatUnits(line.good.made) }));
    setTip(cell, copy.madeTip);
    return;
  }
  const { level } = line.line === 'building' ? line.building : line.row;
  if (level === null) writeMeter(cell, null, NO_FIGURE);
  else writeMeter(cell, level.percent / level.full, `${formatNumber(Math.round(level.percent))}%`);
  setTip(cell, line.line === 'building' ? buildingTip(line.building) : trackTip(line.row));
}

function buildingTip({ share }: ExperienceBuilding): string {
  if (share === null) return '';
  return formatMessage(messages().hud.statisticsExperience.buildingShare, {
    percent: formatNumber(percentOf(share)),
  });
}

function trackTip({ mastered, earned }: ExperienceRow): string {
  const copy = messages().hud.statisticsExperience;
  const lines = mastered > 0 ? [formatMessage(copy.mastered, { count: formatNumber(mastered) })] : [];
  const gained = splitTotal(earned);
  if (gained > 0) {
    lines.push(copy.gainedInRange);
    for (const source of EARNED_SOURCES) {
      if (earned[source] <= 0) continue;
      const percent = formatNumber(percentOf(earned[source] / gained));
      lines.push(formatMessage(copy.sourceLine, { source: copy.sources[source], percent }));
    }
  }
  return lines.join('\n');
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
      track: 'minmax(140px, 1fr)',
      opensDescending: true,
      compare: byRow((row) => row.level?.percent ?? -1),
      render: writeLevel,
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
