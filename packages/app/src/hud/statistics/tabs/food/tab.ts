import { BUILDING_KIND } from '@open-northland/data';
import { formatDuration, formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { button, element, onPress, setClass, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { gestureOf } from '../../../dom/residents-window.js';
import type { StatChartData } from '../../chart/stat-chart.js';
import { createChartSection } from '../../chart-section.js';
import { createScrollColumn } from '../../scroll-column.js';
import type { SeatPerson } from '../../seat-people.js';
import { sectionHead } from '../../section-head.js';
import {
  LIVE_READ_TICKS,
  NEVER_READ,
  type StatisticsTab,
  type StatisticsTabFactory,
  type StatisticsUpdate,
} from '../../tab.js';
import { formatBalance, formatRate, lastsDashTip, lastsText, NO_FIGURE } from '../economy/format.js';
import { asStockedForms, foodTotal, RECENT_MINUTES } from '../economy/rows.js';
import {
  averagedRate,
  FLOW_AVERAGE_MINUTES,
  type FoodKind,
  foodKinds,
  foodReasons,
  foodSavers,
  foodSources,
  foodUses,
  summed,
  usedWithoutSavers,
} from './model.js';
import { createSaversList } from './savers.js';
import { createReasonsTable, createSourcesTable, createUsesTable } from './tables.js';
import './food.css';

/** The chart's share of the tab's height. */
const CHART_SHARE = 0.28;
/** The chart's line over the kinds made. */
const USED_LINE = 'used';
/** The chart's line of what would have been used without the goods that spare food. */
const WITHOUT_LINE = 'without';
/** The chart's layer colour of each dish by content id: red meat, golden bread, blue fish, pink cakes. */
const DISH_LAYERS: Readonly<Record<string, number>> = { meat: 0, bread: 1, fish: 2, candy: 3 };
/** The layer colour of food made as none of them: what the homes' crockery adds. */
const OTHER_LAYER = 4;
/** Digits of a rate at the chart's axis and readout. */
const CHART_DIGITS = 1;

/** The figures of the summary line that only read. */
const FIGURES = ['stock', 'homes', 'made', 'used', 'balance', 'lasts'] as const;

/** The food section: what the seat has to eat and who is hungry, the food made by kind over time under
 *  the food used, then where the food comes from, who takes it, what it is used up on, and the carried goods
 *  that spare it. */
export const createFoodTab: StatisticsTabFactory = (deps): StatisticsTab => {
  const copy = messages().hud.statisticsFood;
  const { content, naming } = deps;
  const isFood = (goodType: number): boolean => systems.isFoodIn(content, goodType);
  const foods = content.goods.map((good) => good.typeId).filter(isFood);
  const homeTypes = content.buildings.filter((b) => b.kind === BUILDING_KIND.home).map((b) => b.typeId);
  const goodName = (goodType: number): string =>
    naming.goodLabel(goodType) ?? naming.goodIdOf(goodType) ?? `#${goodType}`;

  const root = element('div', 'on-stats-tab on-stats-food');
  const summary = element('p', 'on-stats-figures');
  const figure = (node: HTMLElement, label: string, tip: string): HTMLElement => {
    const caption = element('span', 'on-stats-figure__label');
    write(caption, label);
    const value = element('b', '');
    node.append(caption, value);
    setTip(node, tip);
    summary.append(node);
    return value;
  };
  const figures = Object.fromEntries(
    FIGURES.map((id) => [
      id,
      figure(
        element('span', 'on-stats-figure'),
        copy.figures[id],
        formatMessage(copy.figureTips[id], { minutes: RECENT_MINUTES }),
      ),
    ]),
  ) as Record<(typeof FIGURES)[number], HTMLElement>;
  const hungryButton = button('on-stats-figure on-stats-food__hungry');
  const hungryCount = figure(hungryButton, copy.figures.hungry, copy.figureTips.hungry);

  const section = createChartSection({
    title: copy.chart,
    chart: {
      kind: 'stack',
      flat: copy.chartFlat,
      integer: false,
      format: (value) => formatNumber(value, CHART_DIGITS),
    },
    share: CHART_SHARE,
    pickRange: deps.pickRange,
  });
  setTip(section.head, formatMessage(copy.chartTip, { minutes: FLOW_AVERAGE_MINUTES }));

  const sources = createSourcesTable(naming.paintGood);
  const uses = createUsesTable(foods.map((goodType) => ({ goodType, name: goodName(goodType) })));
  const reasons = createReasonsTable();
  const savers = createSaversList(naming.paintGood);
  const tables = [sources, uses, reasons] as const;
  const column = createScrollColumn('on-stats-food__body');
  const columns = element('div', 'on-stats-food__columns');
  const part = (id: string, title: string, tip: string, body: HTMLElement): HTMLElement => {
    const node = element('div', `on-stats-food__part on-stats-food__part--${id}`);
    const { node: head } = sectionHead(title);
    setTip(head, tip);
    node.append(head, body);
    return node;
  };
  const side = (...parts: HTMLElement[]): HTMLElement => {
    const node = element('div', 'on-stats-food__side');
    node.append(...parts);
    return node;
  };
  columns.append(
    side(
      part('sources', copy.sources, copy.sourcesTip, sources.element),
      part('reasons', copy.reasons, copy.reasonsTip, reasons.element),
    ),
    side(
      part('uses', copy.uses, copy.usesTip, uses.element),
      part('savers', copy.savers, copy.saversTip, savers.element),
    ),
  );
  column.element.append(columns);
  const empty = element('p', 'on-stats-empty');
  write(empty, copy.empty);
  root.append(summary, section.head, section.chart, column.element, empty);

  let latest: StatisticsUpdate | null = null;
  let people: readonly SeatPerson[] = [];
  let liveAt = NEVER_READ;

  onPress(hungryButton, (event) => {
    const ids = people.filter((person) => person.hunger !== 'fed').map((person) => person.id);
    if (ids.length === 0) return;
    deps.cue('confirm');
    deps.select(ids, !(event instanceof MouseEvent) || gestureOf(event) === 'show');
  });

  const crockery = systems.cookingWareOf(content);
  const kindName = (kind: FoodKind): string => {
    if (kind.dish === null) return copy.otherFood;
    return kind.dish === crockery ? copy.crockeryFood : goodName(kind.dish);
  };

  const equipOf = new Map(content.goods.map((good) => [good.typeId, good.equip]));
  const usesOf = (goodType: number): number => equipOf.get(goodType)?.uses ?? 1;
  // A percent of the food bar is one of the parts the history counts Energy in.
  const carriedMeal = foods
    .map((food) => equipOf.get(food)?.restorePct?.hunger)
    .find((pct) => pct !== undefined);
  const saverTip = (goodType: number): string => {
    const equip = equipOf.get(goodType);
    if (equip?.formedFrom !== undefined) return copy.saverTips.formed;
    return equip?.mealBonusPct === undefined ? copy.saverTips.relief : copy.saverTips.meal;
  };

  const layerOf = (kind: FoodKind): number =>
    DISH_LAYERS[(kind.dish === null ? undefined : naming.goodIdOf(kind.dish)) ?? ''] ?? OTHER_LAYER;

  const chartData = (update: StatisticsUpdate, kinds: readonly FoodKind[]): StatChartData => {
    const { stats, nowTick, shown } = update;
    const { history } = stats;
    const used = summed(
      history.ticks,
      history.foodUsed.map((entry) => entry.units),
    );
    const without = usedWithoutSavers(stats, used, carriedMeal);
    return {
      ticks: history.ticks,
      series: [
        ...kinds.map((kind) => ({
          id: `kind${kind.dish ?? ''}`,
          label: kindName(kind),
          layer: layerOf(kind),
          values: averagedRate(stats, kind.made),
        })),
        { id: USED_LINE, label: copy.usedLine, values: averagedRate(stats, used), reference: true },
        ...(without === null
          ? []
          : [
              {
                id: WITHOUT_LINE,
                label: copy.withoutLine,
                values: without,
                reference: true,
                tone: 'loss' as const,
              },
            ]),
      ],
      nowTick,
      rangeMinutes: shown,
    };
  };

  const liveFood = (): number => {
    const stock = asStockedForms(content, deps.liveStock());
    return foods.reduce((sum, goodType) => sum + (stock.get(goodType) ?? 0), 0);
  };

  const writeTotal = (stats: StatisticsUpdate['stats']): void => {
    const total = foodTotal(liveFood(), stats);
    write(figures.stock, formatNumber(total.stock ?? 0));
    write(figures.made, total.flow === null ? NO_FIGURE : formatRate(total.flow.produced));
    write(figures.used, total.flow === null ? NO_FIGURE : formatRate(total.flow.consumed));
    write(figures.balance, total.flow === null ? NO_FIGURE : formatBalance(total.flow.balance));
    const gone = total.lasts.kind === 'falls' && total.stock === 0;
    write(figures.lasts, gone ? formatDuration(0) : lastsText(total.lasts, total.stock));
    const { parentElement } = figures.lasts;
    if (parentElement !== null) setTip(parentElement, lastsDashTip(total.lasts) ?? copy.figureTips.lasts);
    setClass(figures.lasts, 'on-stats-lasts--out', total.alert === 'out');
    setClass(figures.lasts, 'on-stats-lasts--low', total.alert === 'low');
  };

  const draw = (update: StatisticsUpdate): void => {
    const { stats, shown, nowTick } = update;
    writeTotal(stats);
    const kinds = foodKinds(stats.history, isFood);
    section.update(chartData(update, kinds), shown, nowTick);
    const useRows = foodUses(stats);
    const nothing = kinds.length === 0 && stats.history.foodUsed.length === 0;
    // The rows listed while nothing was eaten stand in no order worth keeping.
    if (!nothing && !empty.hidden) for (const table of tables) table.thaw();
    setHidden(empty, !nothing);
    setHidden(column.element, nothing);
    section.hide(nothing);
    sources.update(
      foodSources(stats, kinds).map((source) => ({
        ...source,
        name: kindName(source),
        goodId: naming.goodIdOf(source.dish ?? foods[0] ?? 0),
        tip: source.dish !== null && source.dish === crockery ? copy.crockeryFoodTip : '',
      })),
    );
    uses.update(useRows);
    reasons.update(foodReasons(stats));
    savers.update(
      foodSavers(stats, usesOf, carriedMeal).map((row) => ({
        ...row,
        name: goodName(row.goodType),
        goodId: naming.goodIdOf(row.goodType),
        tip: saverTip(row.goodType),
      })),
    );
  };

  const readLive = (): void => {
    liveAt = deps.tick();
    people = deps.people();
    const hungry = people.filter((person) => person.hunger !== 'fed').length;
    const starving = people.filter((person) => person.hunger === 'starving').length;
    write(
      hungryCount,
      starving === 0
        ? formatNumber(hungry)
        : formatMessage(copy.starving, { hungry: formatNumber(hungry), starving: formatNumber(starving) }),
    );
    setClass(hungryButton, 'on-stats-food__hungry--starving', starving > 0);
    write(figures.homes, formatNumber(deps.buildings.stored(homeTypes, foods)));
    if (latest !== null) writeTotal(latest.stats);
  };

  const fit = (): void => {
    section.fit(root.clientWidth, root.clientHeight);
    column.fit();
  };
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
  resize?.observe(root);

  return {
    element: root,
    update(update) {
      latest = update;
      draw(update);
    },
    show() {
      for (const table of tables) table.thaw();
      readLive();
      if (latest !== null) draw(latest);
    },
    refresh() {
      const tick = deps.tick();
      if (tick - liveAt >= LIVE_READ_TICKS || tick < liveAt) readLive();
    },
    forget() {
      latest = null;
      people = [];
      liveAt = NEVER_READ;
    },
    onKey(event) {
      const active = document.activeElement;
      const focused = tables.find((table) => active !== null && table.element.contains(active));
      return (focused ?? sources).onKey(event);
    },
    dispose() {
      resize?.disconnect();
      section.dispose();
      root.remove();
    },
  };
};
