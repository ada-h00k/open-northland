import { element, setClass, setHidden, setReadout, write } from './dom.js';
import { type GoodIconPainter, goodIconMarkup } from './good-slot.js';
import { SOCKET_ICON_PX, setSocketWear } from './socket.js';
import { TIP_DELAY_MS } from './tip-layer.js';
import { chipPlacement } from './tooltip.js';

/** One place of a bundle: its good and the life left of the unit there. */
export interface BundleCell {
  readonly goodId: string;
  /** What the place says under the cursor while the card is held: the good's name over its lines. */
  readonly label: string;
  readonly lines: readonly string[];
  /** The life left in percent; 0 for a place with nothing in it. */
  readonly leftPct: number;
}

export interface BundleCardModel {
  /** A line under the places, such as why the bundle cannot be changed now; empty for none. */
  readonly note: string;
  readonly cells: readonly BundleCell[];
}

/**
 * The tooltip of a socket with a bundle: what the bundle holds, a socket to each of its places. It opens
 * after the delay of a tooltip and follows the cursor as one does, or opens at the socket on keyboard focus.
 * While Alt is down it stays where it is, with its bar lit, and the cursor can go to its places and read their
 * tips. One card serves a panel's every socket.
 */
export interface BundleCard {
  /** The bundle in `socket` as it is now, null for none. Runs each paint, and writes only to an open card. */
  update(socket: HTMLElement, model: BundleCardModel | null): void;
  /** Open over `socket` once {@link update} gives it a bundle. */
  watch(socket: HTMLElement): void;
  close(): void;
}

const HOLD_KEY = 'Alt';

interface DrawnCell {
  readonly well: HTMLElement;
  readonly wear: HTMLElement;
}

/** `panel` is the positioned element the card lies over. */
export function createBundleCard(panel: HTMLElement, icons: GoodIconPainter | undefined): BundleCard {
  const root = element('div', 'on-bundle-card');
  root.hidden = true;
  root.setAttribute('role', 'tooltip');
  const row = element('div', 'on-bundle-card__cells');
  const note = element('p', 'on-bundle-card__note');
  root.append(row, note);
  panel.append(root);

  const models = new WeakMap<HTMLElement, BundleCardModel>();
  let over: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let drawnGoods = '';
  let cells: readonly DrawnCell[] = [];
  /** The cursor, in client px. */
  let at = { x: 0, y: 0 };
  let holdKeyDown = false;
  /** Open with the hold key down. */
  let held = false;

  const drawCell = ({ goodId }: BundleCell): DrawnCell => {
    const well = element('span', 'on-socket', goodIconMarkup(SOCKET_ICON_PX));
    const wear = element('i', 'on-socket__wear');
    well.prepend(wear);
    const frame = well.querySelector('.on-good__frame');
    if (frame instanceof HTMLElement) icons?.(frame, goodId, SOCKET_ICON_PX);
    return { well, wear };
  };
  const paint = (model: BundleCardModel): void => {
    write(note, model.note);
    setHidden(note, model.note === '');
    const goods = model.cells.map(({ goodId }) => goodId).join();
    if (goods !== drawnGoods) {
      drawnGoods = goods;
      cells = model.cells.map(drawCell);
      row.replaceChildren(...cells.map(({ well }) => well));
    }
    model.cells.forEach(({ label, lines, leftPct }, i) => {
      const cell = cells[i];
      if (cell === undefined) return;
      setReadout(cell.well, label, lines);
      setSocketWear(cell.well, cell.wear, leftPct);
      setClass(cell.well, 'on-bundle-card__cell--none', leftPct === 0);
    });
  };
  /** Where a tooltip would be for the cursor; the card's own box is in the panel's px, before its scale. */
  const place = (): void => {
    const box = panel.getBoundingClientRect();
    const scale = box.width / panel.offsetWidth || 1;
    const { left, top } = chipPlacement(
      at.x,
      at.y,
      root.offsetWidth * scale,
      root.offsetHeight * scale,
      window.innerWidth,
      window.innerHeight,
    );
    root.style.left = `${(left - box.left) / scale - panel.clientLeft}px`;
    root.style.top = `${(top - box.top) / scale - panel.clientTop}px`;
  };
  const clearTimer = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const setHeld = (next: boolean): void => {
    held = next;
    setClass(root, 'on-bundle-card--held', next);
  };
  const isPointedAt = (socket: HTMLElement): boolean => socket.matches(':hover, :focus-visible');
  const pressHold = (event: KeyboardEvent): void => {
    if (event.key !== HOLD_KEY) return;
    event.preventDefault(); // alone it would open the browser's menu
    holdKeyDown = true;
    if (over !== null) setHeld(true);
  };
  const release = (): void => {
    holdKeyDown = false;
    if (!held) return;
    setHeld(false);
    if (over !== null && !isPointedAt(over)) close();
  };
  const releaseHold = (event: KeyboardEvent): void => {
    if (event.key !== HOLD_KEY) return;
    event.preventDefault();
    release();
  };
  let keys: AbortController | null = null;
  /** The key counts from the moment the cursor or the focus is on a socket until the card closes. */
  const listen = (): void => {
    keys?.abort();
    keys = new AbortController();
    const { signal } = keys;
    window.addEventListener('keydown', pressHold, { capture: true, signal });
    window.addEventListener('keyup', releaseHold, { capture: true, signal });
    window.addEventListener('blur', release, { signal });
  };
  const close = (): void => {
    clearTimer();
    keys?.abort();
    over = null;
    setHeld(false);
    setHidden(root, true);
  };
  const open = (socket: HTMLElement): void => {
    clearTimer();
    const model = models.get(socket);
    if (model === undefined) return;
    over = socket;
    paint(model);
    setHidden(root, false);
    place();
    setHeld(holdKeyDown);
  };
  return {
    update(socket, model): void {
      if (model === null) models.delete(socket);
      else models.set(socket, model);
      if (over !== socket) return;
      // A panel hidden or repainted under a still cursor sends no leave.
      if (model === null || !(held || isPointedAt(socket))) close();
      else paint(model);
    },
    watch(socket): void {
      const follow = (event: MouseEvent): void => {
        at = { x: event.clientX, y: event.clientY };
        holdKeyDown = event.altKey;
        if (over === socket) place();
      };
      socket.addEventListener('mouseenter', (event) => {
        if (held) return;
        close();
        follow(event);
        listen();
        timer = setTimeout(() => open(socket), TIP_DELAY_MS);
      });
      socket.addEventListener('mousemove', (event) => {
        if (!held) follow(event);
      });
      socket.addEventListener('mouseleave', () => {
        if (!held) close();
      });
      socket.addEventListener('mousedown', close);
      socket.addEventListener('focus', () => {
        if (!socket.matches(':focus-visible')) return;
        const box = socket.getBoundingClientRect();
        at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        holdKeyDown = false;
        listen();
        open(socket);
      });
      socket.addEventListener('blur', () => {
        if (!held) close();
      });
    },
    close,
  };
}
