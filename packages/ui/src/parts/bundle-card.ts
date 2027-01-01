import { element, setClass, setHidden, setStyleVar, write } from './dom.js';
import { type GoodIconPainter, goodIconMarkup } from './good-slot.js';
import { SOCKET_ICON_PX, setSocketWear } from './socket.js';
import { TIP_DELAY_MS } from './tip-layer.js';

/** Design px between the panel's edge and the card beside it. */
const CARD_GAP_PX = 6;

/** One place of a bundle: its good and the life left of the unit there. */
export interface BundleCell {
  readonly goodId: string;
  readonly label: string;
  /** What is left, in words; empty for a unit that does not wear. */
  readonly left: string;
  /** The life left in percent; 0 for a place with nothing in it. */
  readonly leftPct: number;
}

export interface BundleCardModel {
  readonly title: string;
  readonly cells: readonly BundleCell[];
}

/**
 * The second card beside a panel: what the bundle in one socket holds, a socket to each of its places. It
 * opens over a socket the cursor rests on, after the delay of a tooltip, or at once on keyboard focus, and
 * takes no pointer events. One card serves a panel's every socket.
 */
export interface BundleCard {
  /** The bundle in `socket` as it is now, null for none. Runs each paint, and writes only to an open card. */
  update(socket: HTMLElement, model: BundleCardModel | null): void;
  /** Open over `socket` once {@link update} gives it a bundle. */
  watch(socket: HTMLElement): void;
  close(): void;
}

interface DrawnCell {
  readonly root: HTMLElement;
  readonly well: HTMLElement;
  readonly wear: HTMLElement;
  readonly label: HTMLElement;
  readonly left: HTMLElement;
}

/** `panel` is the positioned element the card stands beside, at its left edge. */
export function createBundleCard(panel: HTMLElement, icons: GoodIconPainter | undefined): BundleCard {
  const root = element('div', 'on-bundle-card');
  root.hidden = true;
  root.setAttribute('role', 'tooltip');
  const title = element('p', 'on-bundle-card__title');
  const row = element('div', 'on-bundle-card__cells');
  root.append(title, row);
  panel.append(root);

  const models = new WeakMap<HTMLElement, BundleCardModel>();
  let over: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let drawnGoods = '';
  let cells: readonly DrawnCell[] = [];

  const drawCell = ({ goodId }: BundleCell): DrawnCell => {
    const cell = element('div', 'on-bundle-card__cell');
    const well = element('span', 'on-socket', goodIconMarkup(SOCKET_ICON_PX));
    const wear = element('i', 'on-socket__wear');
    well.prepend(wear);
    const frame = well.querySelector('.on-good__frame');
    if (frame instanceof HTMLElement) icons?.(frame, goodId, SOCKET_ICON_PX);
    const label = element('b', '');
    const left = element('small', '');
    cell.append(well, label, left);
    return { root: cell, well, wear, label, left };
  };
  const paint = (model: BundleCardModel): void => {
    write(title, model.title);
    const goods = model.cells.map(({ goodId }) => goodId).join();
    if (goods !== drawnGoods) {
      drawnGoods = goods;
      cells = model.cells.map(drawCell);
      row.replaceChildren(...cells.map((cell) => cell.root));
    }
    model.cells.forEach(({ label, left, leftPct }, i) => {
      const cell = cells[i];
      if (cell === undefined) return;
      write(cell.label, label);
      write(cell.left, left);
      setSocketWear(cell.well, cell.wear, leftPct);
      setClass(cell.root, 'on-bundle-card__cell--none', leftPct === 0);
    });
  };
  /** Beside the panel, its middle at the socket's; the panel's own box is in client px, so unscaled first. */
  const place = (socket: HTMLElement): void => {
    const box = panel.getBoundingClientRect();
    const scale = box.width / panel.offsetWidth || 1;
    const at = socket.getBoundingClientRect();
    setStyleVar(root, '--card-right', `${panel.clientWidth + CARD_GAP_PX}px`);
    setStyleVar(root, '--card-y', `${((at.top + at.height / 2 - box.top) / scale).toFixed(1)}px`);
  };
  const clearTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const close = (): void => {
    clearTimer();
    over = null;
    setHidden(root, true);
  };
  const open = (socket: HTMLElement): void => {
    clearTimer();
    const model = models.get(socket);
    if (model === undefined) return;
    over = socket;
    paint(model);
    place(socket);
    setHidden(root, false);
  };
  return {
    update(socket, model): void {
      if (model === null) models.delete(socket);
      else models.set(socket, model);
      if (over !== socket) return;
      // A panel hidden or repainted under a still cursor sends no leave.
      if (model === null || !socket.matches(':hover, :focus-visible')) close();
      else paint(model);
    },
    watch(socket): void {
      socket.addEventListener('mouseenter', () => {
        close();
        timer = setTimeout(() => open(socket), TIP_DELAY_MS);
      });
      socket.addEventListener('mouseleave', close);
      socket.addEventListener('mousedown', close);
      socket.addEventListener('focus', () => {
        if (socket.matches(':focus-visible')) open(socket);
      });
      socket.addEventListener('blur', close);
    },
    close,
  };
}
