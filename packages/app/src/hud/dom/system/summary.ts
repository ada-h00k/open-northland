import { formatMessage, messages } from '@open-northland/i18n';
import type { HudModel } from '@open-northland/render';
import { FIGURE, GLYPH } from '@open-northland/ui/icons';
import { setAttribute, setHidden, write } from '@open-northland/ui/parts/dom';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { lastsText } from '../../statistics/tabs/economy/format.js';
import { summaryPopulation } from '../../summary/model.js';
import { type Shortage, type StockShortages, worstShortage } from '../../summary/shortages.js';
import {
  amountOf,
  counterColumns,
  counterShown,
  groupGoods,
  groupTotals,
  isDrinkGroup,
  type MadeGoods,
  STOCK_LAYOUTS,
  type StockCounter,
  type StockGroupId,
  type StockName,
  type StockTally,
  tallyStock,
} from '../../summary/stock.js';
import { goodTipRow, keepTipOnScreen, tipRow } from './breakdown.js';
import { createStockPicture, stockPictureWidth } from './stock-picture.js';
import {
  FREE_MEN_COUNTER_PX,
  fittingLayout,
  personCounterWidth,
  SHORT_ICON_PX,
  stockCounterWidth,
} from './summary-fit.js';

export interface HudSummaryDeps {
  /** Paints the goods' icons in the art this game draws with. */
  readonly paintGood: GoodIconPainter;
  /** A stock entry's good by its content type id; `undefined` when the catalog has no such good. */
  readonly goodIdOf: (goodType: number) => string | undefined;
  /** A good's localized name by string id. */
  readonly goodLabel: (goodId: string) => string;
  /** The goods the shown seat's nations make, by id; the same set until they change. */
  readonly madeGoods: () => MadeGoods;
  /** What the shown seat runs short of. */
  readonly shortages: (model: HudModel, tally: StockTally) => StockShortages;
  /** The seat's men without a trade that a course already claims. */
  readonly civiliansOnCourse: (player: number) => number;
}

/** The counters left of the clock: the men and women, then the stock, each with a breakdown that opens on
 *  hover or focus and stays while the pointer moves into it. */
export interface HudSummary {
  readonly element: HTMLElement;
  /** Show the model as it stands; the same model twice costs nothing. */
  update(model: HudModel): void;
  /** The design px the counters may take; with too few, groups of goods share a counter. */
  setRoom(room: number): void;
  /** Whether a breakdown is open with the keyboard on the counters, and so takes this Escape. */
  takesEscape(event: KeyboardEvent): boolean;
  dispose(): void;
}

/** The counters near the screen's right edge hang their breakdown to the left instead. */
const FLIPPED_GROUPS: ReadonlySet<StockGroupId> = new Set(['weapons', 'armour', 'equipment', 'other']);

/** The most free men their counter counts; more read "9+". */
const FREE_MOST = 9;

/** Tip ids run across mounts, so no two bars on one page share an `aria-describedby` id. */
let nextTipId = 0;

interface CountButton {
  readonly button: HTMLButtonElement;
  readonly figure: HTMLElement;
  readonly name: string;
}

interface TipRow {
  readonly goodId: string;
  readonly row: HTMLElement;
  readonly figure: HTMLElement;
  readonly note: HTMLElement;
}

interface Group {
  readonly root: HTMLElement;
  readonly buttons: readonly CountButton[];
  readonly tip: HTMLElement;
}

/** One stock counter on the page. */
interface StockCounterView {
  readonly counter: StockCounter;
  readonly group: Group;
  readonly count: CountButton;
  readonly columnHost: HTMLElement;
  /** The mark of what runs short, behind the figure. */
  readonly mark: HTMLElement;
  /** How long the food lasts, under the food's breakdown. */
  readonly foodRow: { readonly row: HTMLElement; readonly figure: HTMLElement } | null;
  rows: readonly TipRow[];
  listed: string;
  marked: string;
}

function countButton(name: string, art: string): CountButton {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'on-bar__count';
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = `${art}<b></b>`;
  const figure = button.querySelector('b');
  if (figure === null) throw new Error('summary: count button without a figure');
  return { button, figure, name };
}

const shortageText = ({ minutes }: Shortage): string =>
  minutes === null
    ? messages().hud.statisticsEconomy.gone
    : formatMessage(messages().hud.statisticsEconomy.lasts, {
        time: lastsText({ kind: 'falls', minutes }, null),
      });

export function createHudSummary(deps: HudSummaryDeps): HudSummary {
  const copy = messages().hud.summary;
  const element = document.createElement('div');
  element.className = 'on-summary';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', copy.label);
  let open: Group | null = null;

  const onResize = (): void => {
    if (open !== null) keepTipOnScreen(open.tip);
  };
  window.addEventListener('resize', onResize);

  const show = (group: Group | null): void => {
    if (open === group) return;
    if (open !== null) {
      open.tip.hidden = true;
      for (const { button } of open.buttons) button.setAttribute('aria-expanded', 'false');
    }
    open = group;
    if (group !== null) {
      group.tip.hidden = false;
      keepTipOnScreen(group.tip);
      for (const { button } of group.buttons) button.setAttribute('aria-expanded', 'true');
    }
  };

  const createGroup = (buttons: readonly CountButton[], title: string, flip: boolean): Group => {
    const root = document.createElement('div');
    root.className = flip ? 'on-resource on-resource--flip' : 'on-resource';
    const tip = document.createElement('div');
    tip.className = 'on-tip';
    tip.id = `on-summary-tip-${nextTipId++}`;
    tip.setAttribute('role', 'tooltip');
    tip.hidden = true;
    for (const { button } of buttons) button.setAttribute('aria-describedby', tip.id);
    const heading = document.createElement('h4');
    heading.className = 'on-tip__title';
    heading.textContent = title;
    tip.append(heading);
    root.append(...buttons.map((b) => b.button), tip);
    const made: Group = { root, buttons, tip };
    root.addEventListener('mouseenter', () => show(made));
    root.addEventListener('mouseleave', () => {
      if (open === made) show(null);
    });
    root.addEventListener('focusin', () => show(made));
    root.addEventListener('focusout', (event) => {
      const next = event.relatedTarget;
      if (open === made && !(next instanceof Node && root.contains(next))) show(null);
    });
    for (const { button } of buttons)
      button.addEventListener('click', () => show(open === made ? null : made));
    return made;
  };

  /** `note` follows the count in the button's spoken name. */
  const setCount = ({ button, figure, name }: CountButton, value: number, note = ''): void => {
    write(figure, String(value));
    const said = formatMessage(copy.count, { name, count: value });
    setAttribute(button, 'aria-label', note === '' ? said : `${said}. ${note}`);
  };
  const setRow = (row: { row: HTMLElement; figure: HTMLElement }, value: number): void => {
    write(row.figure, String(value));
    row.row.classList.toggle('on-tip__row--zero', value === 0);
  };

  // Residents: the two grown counters over one breakdown; the children live in the breakdown only.
  const men = countButton(copy.men, FIGURE.man);
  const freeMen = countButton(copy.freeMen, FIGURE.freeMan);
  freeMen.button.classList.add('on-bar__count--free');
  const women = countButton(copy.women, FIGURE.woman);
  const residents = createGroup([men, freeMen, women], copy.residents, false);
  const SUB = 'on-tip__row--sub';
  const NESTED = `${SUB} on-tip__row--sub-nested`;
  const menRow = tipRow(copy.men);
  const womenRow = tipRow(copy.women);
  const workersRow = tipRow(copy.workers, SUB);
  const buildersRow = tipRow(copy.builders, NESTED);
  const civiliansRow = tipRow(copy.civilians, SUB);
  const freeRow = tipRow(copy.free, NESTED);
  const soldiersRow = tipRow(copy.soldiers, SUB);
  const childrenRow = tipRow(copy.children);
  const girlsRow = tipRow(copy.girls, SUB);
  const boysRow = tipRow(copy.boys, SUB);
  const totalRow = tipRow(copy.total, 'on-tip__row--total');
  residents.tip.append(
    menRow.row,
    workersRow.row,
    buildersRow.row,
    civiliansRow.row,
    freeRow.row,
    soldiersRow.row,
    womenRow.row,
    childrenRow.row,
    girlsRow.row,
    boysRow.row,
    totalRow.row,
  );
  element.append(residents.root);

  const nameOf = (name: StockName): string =>
    isDrinkGroup(name) ? deps.goodLabel(name) : copy.categories[name];

  const createCounterView = (counter: StockCounter): StockCounterView => {
    const name = nameOf(counter.name);
    const count = countButton(name, '');
    count.button.prepend(createStockPicture(counter.id, deps.paintGood));
    const mark = document.createElement('i');
    mark.className = 'on-bar__short';
    mark.hidden = true;
    count.button.append(mark);
    const group = createGroup([count], name, FLIPPED_GROUPS.has(counter.id));
    const columnHost = document.createElement('div');
    group.tip.append(columnHost);
    const foodRow =
      counter.id === 'food' ? tipRow(messages().hud.statisticsEconomy.columns.lasts, SUB) : null;
    if (foodRow !== null) group.tip.append(foodRow.row);
    return { counter, group, count, columnHost, mark, foodRow, rows: [], listed: '', marked: '' };
  };

  const layouts = STOCK_LAYOUTS;
  let layout = 0;
  let views: readonly StockCounterView[] = [];
  const mountLayout = (index: number): void => {
    layout = index;
    if (open !== null && open !== residents) show(null);
    for (const { group } of views) group.root.remove();
    views = (layouts[index] ?? []).map(createCounterView);
    element.append(...views.map(({ group }) => group.root));
  };
  mountLayout(layout);

  const fillRows = (
    view: StockCounterView,
    tally: StockTally,
    shortages: StockShortages,
    made: MadeGoods,
  ): void => {
    const columns = counterColumns(view.counter, tally, made);
    const listed = columns.map((column) => column.join()).join(';');
    if (listed !== view.listed) {
      view.listed = listed;
      const wide = columns.length > 1;
      view.group.tip.classList.toggle('on-tip--wide', wide);
      view.columnHost.className = wide ? 'on-tip__columns' : '';
      const rows: TipRow[] = [];
      view.columnHost.replaceChildren(
        ...columns.map((column) => {
          const host = document.createElement('div');
          for (const goodId of column) {
            const made = goodTipRow(deps.goodLabel(goodId), goodId, deps.paintGood);
            const note = document.createElement('i');
            note.className = 'on-tip__short';
            made.figure.before(note);
            host.append(made.row);
            rows.push({ goodId, ...made, note });
          }
          return host;
        }),
      );
      view.rows = rows;
    }
    for (const row of view.rows) {
      setRow(row, amountOf(tally, row.goodId));
      const shortage = shortages.goods.get(row.goodId);
      setHidden(row.note, shortage === undefined);
      if (shortage === undefined) continue;
      write(row.note, shortageText(shortage));
      setAttribute(row.note, 'data-level', shortage.level);
    }
  };

  /** Mark the counter with what presses most: the food as a whole, else the short good by its own icon. */
  const markShortage = (view: StockCounterView, shortages: StockShortages): string => {
    const { counter, count, mark, foodRow } = view;
    const food = counter.id === 'food' ? shortages.food : null;
    if (foodRow !== null) {
      setHidden(foodRow.row, food === null);
      if (food !== null) write(foodRow.figure, lastsOfFood(food));
    }
    const good =
      food === null
        ? worstShortage(
            view.rows.map(({ goodId }) => goodId),
            shortages,
          )
        : null;
    const shortage = food ?? good?.shortage ?? null;
    setHidden(mark, shortage === null);
    if (food === null) count.button.removeAttribute('data-level');
    else setAttribute(count.button, 'data-level', food.level);
    if (shortage === null) return '';
    setAttribute(mark, 'data-level', shortage.level);
    const marked = good?.goodId ?? '';
    if (view.marked !== marked || mark.firstChild === null) {
      view.marked = marked;
      mark.innerHTML = good === null ? GLYPH.warning : goodIconMarkup(SHORT_ICON_PX);
      const frame = mark.querySelector('.on-good__frame');
      if (good !== null && frame instanceof HTMLElement) deps.paintGood(frame, good.goodId, SHORT_ICON_PX);
    }
    return good === null
      ? shortageText(shortage)
      : `${deps.goodLabel(good.goodId)}: ${shortageText(shortage)}`;
  };
  const lastsOfFood = ({ minutes }: Shortage): string =>
    minutes === null ? messages().hud.statisticsEconomy.gone : lastsText({ kind: 'falls', minutes }, null);

  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open !== null) {
      show(null);
      event.stopPropagation();
    }
  });

  let room = Number.POSITIVE_INFINITY;
  let shown: HudModel | null = null;

  const showStock = (model: HudModel, peopleWidth: number): void => {
    const tally = tallyStock(model, deps.goodIdOf);
    const shortages = deps.shortages(model, tally);
    const made = deps.madeGoods();
    const totals = groupTotals(tally);
    const totalOf = ({ members }: StockCounter): number =>
      members.reduce((sum, member) => sum + (totals.get(member) ?? 0), 0);
    const isShort = ({ members }: StockCounter): boolean =>
      members.some((member) =>
        member === 'food'
          ? shortages.food !== null
          : groupGoods(member).some((goodId) => shortages.goods.has(goodId)),
      );
    if (room !== Number.POSITIVE_INFINITY) {
      const widths = layouts.map((counters) =>
        counters
          .filter((counter) => counterShown(counter, tally, made))
          .reduce(
            (sum, counter) =>
              sum + stockCounterWidth(stockPictureWidth(counter.id), totalOf(counter), isShort(counter)),
            peopleWidth,
          ),
      );
      const fitting = fittingLayout(widths, room, layout);
      if (fitting !== layout) mountLayout(fitting);
    }
    for (const view of views) {
      setHidden(view.group.root, !counterShown(view.counter, tally, made));
      fillRows(view, tally, shortages, made);
      setCount(view.count, totalOf(view.counter), markShortage(view, shortages));
    }
  };

  const showPeople = (model: HudModel): number => {
    const population = summaryPopulation(model);
    const free =
      model.player === null ? 0 : Math.max(0, population.civilians - deps.civiliansOnCourse(model.player));
    setHidden(freeMen.button, free === 0);
    setCount(freeMen, free);
    if (free > FREE_MOST) write(freeMen.figure, `${FREE_MOST}+`);
    setCount(women, population.women);
    setCount(men, population.men);
    setRow(womenRow, population.women);
    setRow(menRow, population.men);
    setRow(workersRow, population.workers);
    setRow(buildersRow, population.builders);
    setRow(civiliansRow, population.civilians);
    setRow(freeRow, free);
    setRow(soldiersRow, population.soldiers);
    setRow(childrenRow, population.children);
    setRow(girlsRow, population.girls);
    setRow(boysRow, population.boys);
    setRow(totalRow, population.total);
    return (
      personCounterWidth(population.men) +
      personCounterWidth(population.women) +
      (free === 0 ? 0 : FREE_MEN_COUNTER_PX)
    );
  };

  const update = (model: HudModel): void => {
    if (model === shown) return;
    shown = model;
    showStock(model, showPeople(model));
  };

  return {
    element,
    takesEscape: (event) => open !== null && event.target instanceof Node && element.contains(event.target),
    update,
    setRoom: (next) => {
      if (next === room) return;
      room = next;
      const model = shown;
      shown = null;
      if (model !== null) update(model);
    },
    dispose: () => {
      window.removeEventListener('resize', onResize);
      element.remove();
    },
  };
}
