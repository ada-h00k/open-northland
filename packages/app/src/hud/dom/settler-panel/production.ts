import { formatMessage, messages } from '@open-northland/i18n';
import type { components } from '@open-northland/sim';
import { GLYPH } from '@open-northland/ui/icons';
import { riteIconMarkup } from '@open-northland/ui/parts/button-icon';
import { createCounter } from '@open-northland/ui/parts/counter';
import {
  button,
  element,
  setAttribute,
  setClass,
  setHidden,
  setTip,
  write,
} from '@open-northland/ui/parts/dom';
import {
  createRoundButton,
  type RoundButtonFace,
  type RoundButtonModel,
} from '@open-northland/ui/parts/round-button';
import { createSection } from '@open-northland/ui/parts/section';
import { createSwitch } from '@open-northland/ui/parts/switch';
import {
  PRODUCTION_COUNT_MAX,
  PRODUCTION_UNLIMITED,
  type PriestTaskRow,
  type SettlerPanelModel,
  type SettlerProductionModel,
  type SettlerProductionRow,
} from '../../details-panel/model/index.js';
import { counterRefusal } from '../refused-orders.js';
import type { SettlerPanelDeps } from './actions.js';

const COUNTER_RANGE = { max: PRODUCTION_COUNT_MAX, unlimited: PRODUCTION_UNLIMITED };

/** The good's button is "only this one", and with Ctrl it adds the good to what is made or takes it
 *  out (its counter to ∞ or 0, the other rows untouched): its wording names making for a craft and
 *  gathering for a gatherer, the orders are the same. */
function goodButton(
  kind: SettlerProductionModel['kind'],
  row: SettlerProductionRow,
  refused: string | undefined,
): RoundButtonModel {
  const copy = messages().hud.settlerPanel;
  const face = { goodId: row.goodId };
  const barred = row.locked ?? refused;
  if (barred !== undefined) return { face, label: row.label, tooltip: barred, enabled: false };
  const label = formatMessage(copy.onlyThisLabel, { good: row.label });
  const only = kind === 'craft' ? copy.onlyThis : copy.gatherOnly;
  const toggle = row.count === 0 ? copy.addProduct : copy.removeProduct;
  return { face, label, tooltip: `${only} · ${toggle}` };
}

/** The Ctrl press's counter: a stopped good starts for good, a running one stops. */
export function toggledProductionCount(count: number): number {
  return count === 0 ? PRODUCTION_UNLIMITED : 0;
}

/** The picture of each task: the oil a blessing takes, and the grace. */
const TASK_FACES: Readonly<Record<components.PriestTask, RoundButtonFace>> = {
  bless: { goodId: 'holy_oil' },
  grace: { glyph: riteIconMarkup('grace', 'on-prod-row__rite') },
};

/** The task's button, "only this one" as a good's is. */
function taskButton(row: PriestTaskRow, refused: string | undefined): RoundButtonModel {
  const copy = messages().hud.settlerPanel;
  const face = TASK_FACES[row.task];
  if (refused !== undefined) return { face, label: row.label, tooltip: refused, enabled: false };
  const toggle = row.count === 0 ? copy.addProduct : copy.removeProduct;
  return {
    face,
    label: formatMessage(copy.onlyThisLabel, { good: row.label }),
    tooltip: `${row.tooltip}\n${copy.onlyThisTask} · ${toggle}`,
  };
}

interface RowView {
  readonly item: HTMLLIElement;
  /** `refused`: why the seat's orders are refused, undefined while it may give them. */
  update(production: SettlerProductionModel, index: number, refused: string | undefined): void;
}

/** Which rows a model shows, whatever they are set to. */
function rowsKey(production: SettlerProductionModel): string {
  const keys =
    production.kind === 'priest'
      ? production.rows.map((row) => row.task)
      : production.rows.map((row) => row.goodType);
  return `${production.kind}:${keys.join(',')}`;
}

/** The rows a folded Production keeps; the fold is the last resort when the panel would run past the
 *  plane with the experience section already folded. */
const PRODUCTION_FOLDED_MAX = 3;

/** Production: one row per product the trade makes or gathers here, the good's button, its name, and
 *  its counter, or for a locked product a lock seal on the good and a note in the counter's place. A
 *  priest's rows are his tasks, each with a switch. Open in full for every person; folds behind its
 *  "N more" toggle only when the panel asks, and opens again for another person. */
export interface ProductionSection {
  readonly element: HTMLElement;
  /** True when the rows changed shape, so the owner asks the frame whether everything fits. */
  update(model: SettlerPanelModel, fresh: boolean): boolean;
  fold(): void;
}

export function createProductionSection(
  deps: SettlerPanelDeps,
  current: () => SettlerPanelModel | null,
): ProductionSection {
  const { actions } = deps;
  const root = element('div', '');
  const toggle = button('on-more');
  const title = createSection(toggle);
  const list = element('ul', 'on-prod');
  root.append(title.element, list);
  let shown = '';
  let rows: RowView[] = [];
  let open = true;
  let folded = false;
  const paintToggle = (): void => {
    const copy = messages().hud.settlerPanel;
    const hidden = Math.max(0, rows.length - PRODUCTION_FOLDED_MAX);
    setHidden(toggle, hidden === 0 || !folded);
    write(toggle, open ? copy.fewerRows : formatMessage(copy.moreRows, { count: hidden }));
    setAttribute(toggle, 'aria-expanded', String(open));
    setClass(list, 'on-prod--open', open);
    for (const [index, view] of rows.entries())
      setClass(view.item, 'on-prod-row--more', index >= PRODUCTION_FOLDED_MAX);
  };
  toggle.addEventListener('click', () => {
    open = !open;
    paintToggle();
  });

  const id = (): number => current()?.entityId ?? -1;

  const productView = (goodType: number): RowView => {
    let shownRow: SettlerProductionRow | null = null;
    const item = element('li', 'on-prod-row');
    const good = createRoundButton(
      'good',
      (event) => {
        if (event.ctrlKey || event.metaKey) {
          if (shownRow !== null)
            actions.setProductionCount(id(), goodType, toggledProductionCount(shownRow.count));
        } else actions.onlyProduct(id(), goodType);
      },
      deps.icons,
    );
    const name = element('span', 'on-prod-row__name');
    const counter = createCounter(COUNTER_RANGE, (next) => actions.setProductionCount(id(), goodType, next));
    // A seal over the good's button, not a control: the button's tooltip already says why it is locked.
    const lock = element('span', 'on-prod-row__lock', GLYPH.lock);
    lock.setAttribute('aria-hidden', 'true');
    const lockedNote = element('span', 'on-prod-row__locked');
    item.append(good.element, lock, name, counter.element, lockedNote);
    return {
      item,
      update(production, index, refused): void {
        const row = production.kind === 'priest' ? undefined : production.rows[index];
        if (row === undefined) return;
        shownRow = row;
        const copy = messages().hud.settlerPanel;
        good.update(goodButton(production.kind, row, refused));
        write(name, row.label);
        setClass(item, 'on-prod-row--locked', row.locked !== null);
        setClass(item, 'on-prod-row--stopped', row.count === 0);
        setHidden(lock, row.locked === null);
        setHidden(lockedNote, row.locked === null);
        if (row.locked !== null) {
          write(lockedNote, copy.productLocked);
          setTip(lockedNote, row.locked);
        }
        setHidden(counter.element, row.locked !== null);
        counter.update({
          value: row.count,
          lessLabel: formatMessage(copy.less, { good: row.label }),
          moreLabel: formatMessage(copy.more, { good: row.label }),
          lessTooltip: copy.lessTooltip,
          moreTooltip: copy.moreTooltip,
          ...counterRefusal(refused),
        });
      },
    };
  };

  const taskView = ({ task, label, tooltip }: PriestTaskRow): RowView => {
    const item = element('li', 'on-prod-row');
    let on = true;
    const order = (next: components.PriestTaskOrder): void => actions.setPriestTask(id(), task, next);
    const turn = (next: boolean): void => order(next ? 'on' : 'off');
    const face = createRoundButton(
      'good',
      (event) => {
        if (event.ctrlKey || event.metaKey) turn(!on);
        else order('only');
      },
      deps.icons,
    );
    const name = element('span', 'on-prod-row__name', label);
    const toggle = createSwitch(label, tooltip, turn);
    item.append(face.element, name, toggle.element);
    return {
      item,
      update(production, index, refused): void {
        const row = production.kind === 'priest' ? production.rows[index] : undefined;
        if (row === undefined) return;
        on = row.count > 0;
        face.update(taskButton(row, refused));
        setClass(item, 'on-prod-row--stopped', !on);
        setTip(toggle.element, refused ?? tooltip);
        toggle.update(on, refused === undefined);
      },
    };
  };

  return {
    element: root,
    update(model, fresh): boolean {
      const production = model.production;
      setHidden(root, production === null);
      if (production === null) return false;
      if (fresh) {
        open = true;
        folded = false;
      }
      title.update(messages().hud.production);
      const key = rowsKey(production);
      const reshaped = key !== shown;
      if (reshaped) {
        shown = key;
        rows =
          production.kind === 'priest'
            ? production.rows.map(taskView)
            : production.rows.map((row) => productView(row.goodType));
        list.replaceChildren(...rows.map((view) => view.item));
      }
      paintToggle();
      rows.forEach((view, index) => {
        view.update(production, index, model.ordersRefused);
      });
      return fresh || reshaped;
    },
    fold(): void {
      if (!open || rows.length <= PRODUCTION_FOLDED_MAX) return;
      open = false;
      folded = true;
      paintToggle();
    },
  };
}
