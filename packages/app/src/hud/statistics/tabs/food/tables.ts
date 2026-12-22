import { compareLabels, formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { setTip } from '@open-northland/ui/parts/dom';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { createTableGrid, type GridColumn, type TableGrid } from '@open-northland/ui/parts/table-grid';
import type { GridSort } from '@open-northland/ui/parts/table-grid-model';
import { writeMeter } from '../../meter.js';
import { percentOf } from '../../percent.js';
import { formatRate, NO_FIGURE } from '../economy/format.js';
import { ROW_ICON_PX } from '../economy/table.js';
import type { FoodReasonRow, FoodSaverRow, FoodSource, FoodUseRow } from './model.js';

/** Digits of a "one meal every" figure under ten minutes; a longer wait is whole minutes. */
const MEAL_DIGITS = 1;
const WHOLE_MEAL_MINUTES = 10;
/** Design px of the uses table's width under which it leaves out how often a person eats. */
const MEALS_COLLAPSE_BELOW = 360;

const BY_SHARE: GridSort = { column: 'share', descending: true };

/** A share as whole percent; one too small to show still says there is some. */
function shareText(share: number): string {
  const percent = percentOf(share);
  return share > 0 && percent === 0 ? `< ${formatNumber(1)}%` : `${formatNumber(percent)}%`;
}

interface SharedRow {
  readonly perMinute: number;
  readonly share: number;
}

function rateColumn<R extends SharedRow>(tip: string): GridColumn<R> {
  return {
    id: 'rate',
    label: messages().hud.statisticsFood.columns.rate,
    tip,
    track: '40px',
    numeric: true,
    opensDescending: true,
    text: (row) => formatRate(row.perMinute),
    compare: (a, b) => a.perMinute - b.perMinute,
  };
}

/** The share as a meter, which every table of the section ends with. */
function shareColumn<R extends SharedRow>(tip: string): GridColumn<R> {
  return {
    id: 'share',
    label: messages().hud.statisticsFood.columns.share,
    tip,
    track: 'minmax(96px, 0.7fr)',
    opensDescending: true,
    compare: (a, b) => a.share - b.share,
    render: (row, cell) => writeMeter(cell, row.share, shareText(row.share)),
  };
}

/** The column of a row's good icon; a row without a content id leaves it blank. */
function iconColumn<R extends { readonly goodId: string | undefined }>(
  paintGood: GoodIconPainter | undefined,
): GridColumn<R> {
  return {
    id: 'icon',
    label: '',
    track: `${ROW_ICON_PX + 2}px`,
    render: (row, cell) => {
      if (cell.firstChild !== null || row.goodId === undefined) return;
      cell.innerHTML = goodIconMarkup(ROW_ICON_PX);
      const frame = cell.querySelector('.on-good__frame');
      if (frame instanceof HTMLElement) paintGood?.(frame, row.goodId, ROW_ICON_PX);
    },
  };
}

/** The key of what was made as no dish; every dish keys by its good type, which is never negative. */
const NO_DISH = -1;

export interface SourceLine extends FoodSource {
  readonly name: string;
  /** The content id its icon is painted by. */
  readonly goodId: string | undefined;
  /** Said over its name; empty for none. */
  readonly tip: string;
}

export function createSourcesTable(paintGood: GoodIconPainter | undefined): TableGrid<SourceLine, number> {
  const copy = messages().hud.statisticsFood;
  return createTableGrid<SourceLine, number>({
    label: copy.sources,
    columns: [
      iconColumn(paintGood),
      {
        id: 'name',
        label: copy.columns.kind,
        track: 'minmax(90px, 1fr)',
        truncate: true,
        compare: (a, b) => compareLabels()(a.name, b.name),
        render: (row, cell) => {
          cell.textContent = row.name;
          setTip(cell, row.tip);
        },
      },
      rateColumn(copy.tips.madeRate),
      shareColumn(copy.tips.madeShare),
    ],
    keyOf: (row) => row.dish ?? NO_DISH,
    sort: BY_SHARE,
    inactive: (row) => row.perMinute === 0,
  });
}

function mealText(minutes: number | null): string {
  if (minutes === null) return NO_FIGURE;
  const digits = minutes < WHOLE_MEAL_MINUTES ? MEAL_DIGITS : 0;
  return formatMessage(messages().hud.statisticsFood.mealEvery, {
    minutes: formatNumber(minutes, digits, digits),
  });
}

/** `foods` are those besides the plain one, each named: a column says how much of a use was that food, while
 *  any was. */
export function createUsesTable(
  foods: readonly { readonly goodType: number; readonly name: string }[],
): TableGrid<FoodUseRow, string> {
  const copy = messages().hud.statisticsFood;
  return createTableGrid<FoodUseRow, string>({
    label: copy.uses,
    columns: [
      {
        id: 'use',
        label: copy.columns.use,
        track: 'minmax(112px, 1fr)',
        truncate: true,
        compare: (a, b) => compareLabels()(copy.useNames[a.use], copy.useNames[b.use]),
        render: (row, cell) => {
          cell.textContent = copy.useNames[row.use];
          setTip(cell, copy.useTips[row.use]);
        },
      },
      {
        id: 'meal',
        label: copy.columns.meal,
        tip: copy.tips.meal,
        track: '50px',
        numeric: true,
        collapseBelow: MEALS_COLLAPSE_BELOW,
        text: (row) => mealText(row.mealEvery),
        compare: (a, b) => (a.mealEvery ?? Number.MAX_VALUE) - (b.mealEvery ?? Number.MAX_VALUE),
      },
      rateColumn(copy.tips.usedRate),
      ...foods.map(
        (food): GridColumn<FoodUseRow> => ({
          id: `food${food.goodType}`,
          label: formatMessage(copy.columns.food, { food: food.name }),
          tip: formatMessage(copy.tips.food, { food: food.name }),
          track: '52px',
          numeric: true,
          opensDescending: true,
          absent: (rows) => rows.every((row) => !row.byFood.has(food.goodType)),
          text: (row) => formatRate(row.byFood.get(food.goodType) ?? 0),
          compare: (a, b) => (a.byFood.get(food.goodType) ?? 0) - (b.byFood.get(food.goodType) ?? 0),
        }),
      ),
      shareColumn(copy.tips.usedShare),
    ],
    keyOf: (row) => row.use,
    sort: BY_SHARE,
    inactive: (row) => row.perMinute === 0,
  });
}

export function createReasonsTable(): TableGrid<FoodReasonRow, string> {
  const copy = messages().hud.statisticsFood;
  return createTableGrid<FoodReasonRow, string>({
    label: copy.reasons,
    columns: [
      {
        id: 'reason',
        label: copy.columns.reason,
        track: 'minmax(120px, 1fr)',
        truncate: true,
        compare: (a, b) => compareLabels()(copy.reasonNames[a.reason], copy.reasonNames[b.reason]),
        render: (row, cell) => {
          cell.textContent = copy.reasonNames[row.reason];
          setTip(cell, copy.reasonTips[row.reason]);
        },
      },
      rateColumn(copy.tips.reasonRate),
      shareColumn(copy.tips.usedShare),
    ],
    keyOf: (row) => row.reason,
    sort: BY_SHARE,
  });
}

export interface SaverLine extends FoodSaverRow {
  readonly name: string;
  readonly goodId: string | undefined;
  /** What a use of it does, over its name. */
  readonly tip: string;
}

export function createSaversTable(paintGood: GoodIconPainter | undefined): TableGrid<SaverLine, number> {
  const copy = messages().hud.statisticsFood;
  const figure = (
    id: 'usedUp' | 'saved' | 'each',
    track: string,
    value: (row: SaverLine) => number,
  ): GridColumn<SaverLine> => ({
    id,
    label: copy.columns[id],
    tip: copy.tips[id],
    track,
    numeric: true,
    opensDescending: true,
    text: (row) => formatRate(value(row)),
    compare: (a, b) => value(a) - value(b),
  });
  return createTableGrid<SaverLine, number>({
    label: copy.savers,
    columns: [
      iconColumn(paintGood),
      {
        id: 'good',
        label: copy.columns.good,
        track: 'minmax(90px, 1fr)',
        truncate: true,
        compare: (a, b) => compareLabels()(a.name, b.name),
        render: (row, cell) => {
          cell.textContent = row.name;
          setTip(cell, row.tip);
        },
      },
      figure('usedUp', '64px', (row) => row.perMinute),
      figure('saved', '84px', (row) => row.saved),
      figure('each', '60px', (row) => row.each),
    ],
    keyOf: (row) => row.goodType,
    sort: { column: 'saved', descending: true },
    inactive: (row) => row.perMinute === 0 && row.saved === 0,
  });
}
