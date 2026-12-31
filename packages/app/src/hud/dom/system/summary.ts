import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import type { HudModel } from '@open-northland/render';
import { FIGURE } from '@open-northland/ui/icons';
import { removeAttribute, setAttribute, setClass, setHidden, write } from '@open-northland/ui/parts/dom';
import type { GoodIconPainter } from '@open-northland/ui/parts/good-slot';
import type { GiveSwitchId } from '@open-northland/world/game/assistant-grant-ids';
import type { Carriers, SwitchCarriers } from '@open-northland/world/game/assistant-shortages';
import { lastsText } from '../../statistics/tabs/economy/format.js';
import type { Housing } from '../../summary/housing.js';
import { summaryPopulation } from '../../summary/model.js';
import { type Shortage, type StockShortages, shortGoods } from '../../summary/shortages.js';
import {
  amountOf,
  CARRIED_GOODS,
  counterColumns,
  groupTotals,
  isSoloGroup,
  LISTED_GOODS,
  type MadeGoods,
  STOCK_LAYOUTS,
  type StockCounter,
  type StockGroupId,
  type StockName,
  type StockTally,
  tallyStock,
} from '../../summary/stock.js';
import { goodTipRow, keepTipOnScreen, tipRow } from './breakdown.js';
import { createStockPicture, type StockPictureView, stockPictureWidth } from './stock-picture.js';
import { fittingLayout, personCounterWidth, stockCounterWidth } from './summary-fit.js';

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
  /** The families in the seat's homes, read only while the residents' breakdown is open. */
  readonly housing: (player: number) => Housing;
  /** Who of the seat's men carries the goods of each switch, read only while a breakdown that tells it is
   *  open. */
  readonly carriers: (
    player: number,
    switches: readonly GiveSwitchId[],
  ) => ReadonlyMap<GiveSwitchId, SwitchCarriers>;
}

/** The counters left of the clock: the men and women, then the stock, each with a breakdown that opens on
 *  hover or focus and stays while the pointer moves into it. */
export interface HudSummary {
  readonly element: HTMLElement;
  /** Show the model as it stands, once a frame; nothing is redrawn while nothing changed. */
  update(model: HudModel): void;
  /** The design px the counters may take; with too few, groups of goods share a counter. */
  setRoom(room: number): void;
  /** Whether a breakdown is open with the keyboard on the counters, and so takes this Escape. */
  takesEscape(event: KeyboardEvent): boolean;
  dispose(): void;
}

/** The counters near the screen's right edge hang their breakdown to the left instead. */
const FLIPPED_GROUPS: ReadonlySet<StockGroupId> = new Set([
  'weapons',
  'armour',
  'equipment',
  'coin',
  'holy_oil',
  'other',
]);

/** The good whose icon stands for all the food. */
const FOOD_FACE = 'food_simple';

/** The most free men the small figure counts; more read "9+". */
const FREE_MOST = 9;

/** Tip ids run across mounts, so no two bars on one page share an `aria-describedby` id. */
let nextTipId = 0;

interface CountButton {
  readonly button: HTMLButtonElement;
  readonly figure: HTMLElement;
  readonly name: string;
}

interface FigureRow {
  readonly row: HTMLElement;
  readonly figure: HTMLElement;
}

interface TipRow extends FigureRow {
  readonly goodId: string;
  readonly note: HTMLElement;
  /** Who carries the good, under its row; null for a good nobody is given. */
  readonly carriers: {
    readonly id: GiveSwitchId;
    readonly soldiers: FigureRow;
    readonly settlers: FigureRow;
  } | null;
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
  readonly picture: StockPictureView;
  /** How long the food lasts, under the food's breakdown. */
  readonly foodRow: FigureRow | null;
  rows: readonly TipRow[];
  listed: string;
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

/** The goods a counter's picture chooses from, of those it lists. The food is one icon, whatever is eaten, and
 *  a good no group names, a chest's find, may have no icon at all. */
const picturedGoods = ({ members }: StockCounter, listed: readonly string[]): readonly string[] =>
  listed.filter(
    (goodId) => LISTED_GOODS.has(goodId) && !(members.includes('food') && goodId === 'food_extra'),
  );

/** Whether a counter's picture never holds more than one icon. */
const hasOneIcon = ({ id, members }: StockCounter): boolean =>
  members.length === 1 && (id === 'food' || isSoloGroup(id));

const totalOf = (members: readonly StockGroupId[], totals: ReadonlyMap<StockGroupId, number>): number =>
  members.reduce((sum, member) => sum + (totals.get(member) ?? 0), 0);

/** "gone", or the time a short stock lasts. */
const lastsOf = ({ minutes }: Shortage): string =>
  minutes === null ? messages().hud.statisticsEconomy.gone : lastsText({ kind: 'falls', minutes }, null);

/** {@link lastsOf} as a phrase that stands beside a good's name. */
const shortageText = (shortage: Shortage): string =>
  shortage.minutes === null
    ? lastsOf(shortage)
    : formatMessage(messages().hud.statisticsEconomy.lasts, { time: lastsOf(shortage) });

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
      if (group === residents) showHousing();
      const view = views.find((stock) => stock.group === group);
      if (view !== undefined) showCarriers(view);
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
  const setRow = (row: FigureRow, value: number): void => {
    write(row.figure, String(value));
    row.row.classList.toggle('on-tip__row--zero', value === 0);
  };
  const setShareRow = ({ row, figure }: FigureRow, part: number, whole: number): void => {
    write(figure, `${formatNumber(part)} / ${formatNumber(whole)}`);
    setClass(row, 'on-tip__row--zero', part === 0);
  };

  // Residents: the two counters, each with the children of its sex, over one breakdown.
  const men = countButton(copy.men, FIGURE.man);
  const freeMen = document.createElement('i');
  freeMen.className = 'on-bar__free';
  men.button.append(freeMen);
  const women = countButton(copy.women, FIGURE.woman);
  const residents = createGroup([men, women], copy.residents, false);
  const SUB = 'on-tip__row--sub';
  const NESTED = `${SUB} on-tip__row--sub-nested`;
  const menRow = tipRow(copy.men);
  const womenRow = tipRow(copy.women);
  const workersRow = tipRow(copy.workers, SUB);
  const buildersRow = tipRow(copy.builders, NESTED);
  const civiliansRow = tipRow(copy.civilians, SUB);
  const freeRow = tipRow(copy.free, NESTED);
  const soldiersRow = tipRow(copy.soldiers, SUB);
  const housedFamiliesRow = tipRow(copy.housedFamilies, SUB);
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
    boysRow.row,
    womenRow.row,
    housedFamiliesRow.row,
    girlsRow.row,
    totalRow.row,
  );
  element.append(residents.root);

  const nameOf = (name: StockName): string =>
    isSoloGroup(name) ? deps.goodLabel(name) : copy.categories[name];

  const createCounterView = (counter: StockCounter): StockCounterView => {
    const name = nameOf(counter.name);
    const count = countButton(name, '');
    const joinedFood = counter.id === 'food' && counter.members.length > 1;
    const picture = createStockPicture(deps.paintGood, {
      oneIcon: hasOneIcon(counter),
      pinned: joinedFood ? FOOD_FACE : null,
    });
    count.button.prepend(picture.element);
    const group = createGroup([count], name, FLIPPED_GROUPS.has(counter.id));
    const columnHost = document.createElement('div');
    group.tip.append(columnHost);
    const foodRow =
      counter.id === 'food' ? tipRow(messages().hud.statisticsEconomy.columns.lasts, SUB) : null;
    if (foodRow !== null) group.tip.append(foodRow.row);
    return { counter, group, count, columnHost, picture, foodRow, rows: [], listed: '' };
  };

  let layout = 0;
  let views: readonly StockCounterView[] = [];
  /** Swap in a layout's counters; the keyboard and an open breakdown pass to the counter that now holds the
   *  same goods. */
  const mountLayout = (index: number): void => {
    layout = index;
    const focused = views.find(({ count }) => count.button === document.activeElement);
    const opened = views.find(({ group }) => group === open);
    if (opened !== undefined) show(null);
    for (const { group } of views) group.root.remove();
    views = (STOCK_LAYOUTS[index] ?? []).map(createCounterView);
    element.append(...views.map(({ group }) => group.root));
    const heirOf = ({ counter }: StockCounterView): StockCounterView | undefined =>
      views.find(({ counter: { members } }) => members.includes(counter.id));
    if (focused !== undefined) heirOf(focused)?.count.button.focus({ preventScroll: true });
    if (opened !== undefined) show(heirOf(opened)?.group ?? null);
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
            const tip = goodTipRow(deps.goodLabel(goodId), goodId, deps.paintGood);
            const note = document.createElement('i');
            note.className = 'on-tip__short';
            tip.figure.before(note);
            host.append(tip.row);
            const id = CARRIED_GOODS.get(goodId);
            const carriers =
              id === undefined
                ? null
                : { id, soldiers: tipRow(copy.soldiers, SUB), settlers: tipRow(copy.settlers, SUB) };
            if (carriers !== null) host.append(carriers.soldiers.row, carriers.settlers.row);
            rows.push({ goodId, ...tip, note, carriers });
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

  /** Picture the counter's goods, the short ones ringed; the answer names those for the button's spoken name. */
  const showPicture = (
    view: StockCounterView,
    tally: StockTally,
    totals: ReadonlyMap<StockGroupId, number>,
    shortages: StockShortages,
    tick: number,
  ): string => {
    const { counter, count, picture, foodRow } = view;
    const food = counter.id === 'food' ? shortages.food : null;
    if (foodRow !== null) {
      setHidden(foodRow.row, food === null);
      if (food !== null) write(foodRow.figure, lastsOf(food));
    }
    // Any food feeds anyone, so the figure is the short stock itself and takes the colour too, unless it
    // counts grain and drinks with it.
    const isFoodAlone = counter.members.length === 1;
    if (food === null || !isFoodAlone) removeAttribute(count.button, 'data-level');
    else setAttribute(count.button, 'data-level', food.level);
    const listed = picturedGoods(
      counter,
      view.rows.map(({ goodId }) => goodId),
    );
    const short = shortGoods(listed, shortages);
    picture.show(
      listed.map((goodId) => ({
        goodId,
        // The one icon of the food speaks for the cakes too.
        amount: goodId === FOOD_FACE ? totalOf(['food'], totals) : amountOf(tally, goodId),
      })),
      food === null ? short : [{ goodId: FOOD_FACE, shortage: food }, ...short],
      tick,
    );
    return [
      ...(food === null
        ? []
        : [isFoodAlone ? shortageText(food) : `${deps.goodLabel(FOOD_FACE)}: ${shortageText(food)}`]),
      ...short.map(({ goodId, shortage }) => `${deps.goodLabel(goodId)}: ${shortageText(shortage)}`),
    ].join(', ');
  };

  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && open !== null) {
      show(null);
      event.stopPropagation();
    }
  });

  let room = Number.POSITIVE_INFINITY;
  let peopleWidth = 0;
  let shown: {
    readonly model: HudModel;
    readonly tally: StockTally;
    readonly shortages: StockShortages;
    readonly made: MadeGoods;
  } | null = null;

  const showStock = ({ model, tally, shortages, made }: NonNullable<typeof shown>): void => {
    const totals = groupTotals(tally);
    const widths = STOCK_LAYOUTS.map((counters) =>
      counters.reduce(
        (sum, counter) =>
          sum + stockCounterWidth(stockPictureWidth(hasOneIcon(counter)), totalOf(counter.members, totals)),
        peopleWidth,
      ),
    );
    const fitting = fittingLayout(widths, room, layout);
    if (fitting !== layout) mountLayout(fitting);
    for (const view of views) {
      fillRows(view, tally, shortages, made);
      setCount(
        view.count,
        totalOf(view.counter.members, totals),
        showPicture(view, tally, totals, shortages, model.tick),
      );
      if (view.group === open) showCarriers(view);
    }
  };

  const showHousing = (): void => {
    const player = shown?.model.player ?? null;
    setHidden(housedFamiliesRow.row, player === null);
    if (player === null) return;
    const { families, places } = deps.housing(player);
    setShareRow(housedFamiliesRow, families, places);
  };

  /** Count who carries the goods the open breakdown lists. A side with nobody the good helps has no row. */
  const showCarriers = ({ rows }: StockCounterView): void => {
    const listed = rows.flatMap(({ carriers }) => carriers ?? []);
    if (listed.length === 0) return;
    const player = shown?.model.player ?? null;
    const counts =
      player === null
        ? null
        : deps.carriers(
            player,
            listed.map(({ id }) => id),
          );
    const showSide = (row: FigureRow, side: Carriers | undefined): void => {
      const isEmpty = side === undefined || side.men === 0;
      setHidden(row.row, isEmpty);
      if (!isEmpty) setShareRow(row, side.carrying, side.men);
    };
    for (const { id, soldiers, settlers } of listed) {
      const held = counts?.get(id);
      showSide(soldiers, held?.soldiers);
      showSide(settlers, held?.settlers);
    }
  };

  const showPeople = (model: HudModel): number => {
    const population = summaryPopulation(model);
    const allMen = population.men + population.boys;
    const allWomen = population.women + population.girls;
    const free =
      model.player === null ? 0 : Math.max(0, population.civilians - deps.civiliansOnCourse(model.player));
    write(freeMen, free === 0 ? '' : free > FREE_MOST ? `${FREE_MOST}+` : String(free));
    setCount(women, allWomen);
    setCount(men, allMen, free === 0 ? '' : formatMessage(copy.count, { name: copy.freeMen, count: free }));
    setRow(womenRow, allWomen);
    setRow(menRow, allMen);
    setRow(workersRow, population.workers);
    setRow(buildersRow, population.builders);
    setRow(civiliansRow, population.civilians);
    setRow(freeRow, free);
    setRow(soldiersRow, population.soldiers);
    setRow(girlsRow, population.girls);
    setRow(boysRow, population.boys);
    setRow(totalRow, population.total);
    return personCounterWidth(allMen) + personCounterWidth(allWomen);
  };

  const update = (model: HudModel): void => {
    const last = shown;
    const isNew = last?.model !== model;
    const tally = last === null || isNew ? tallyStock(model, deps.goodIdOf) : last.tally;
    // These may change while the clock stands: an answer lands, or another seat's work is judged.
    const shortages = deps.shortages(model, tally);
    const made = deps.madeGoods();
    if (!isNew && last?.shortages === shortages && last.made === made) return;
    // Another seat's pictures start afresh, not from the goods the last seat had.
    if (last !== null && last.model.player !== model.player) mountLayout(layout);
    shown = { model, tally, shortages, made };
    if (isNew) peopleWidth = showPeople(model);
    if (isNew && open === residents) showHousing();
    showStock(shown);
  };

  return {
    element,
    takesEscape: (event) => open !== null && event.target instanceof Node && element.contains(event.target),
    update,
    setRoom: (next) => {
      if (next === room) return;
      room = next;
      if (shown !== null) showStock(shown);
    },
    dispose: () => {
      window.removeEventListener('resize', onResize);
      element.remove();
    },
  };
}
