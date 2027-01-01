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

/** The socket the card is for, and the state that keeps it open there. */
interface Attended {
  readonly socket: HTMLElement;
  readonly by: ':hover' | ':focus-visible';
  /** The delay before opening has passed. */
  rested: boolean;
}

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
  let attended: Attended | null = null;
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
  const isAttended = (): boolean => attended?.socket.matches(attended.by) === true;
  const conceal = (): void => {
    setHeld(false);
    setHidden(root, true);
  };
  let listeners: AbortController | null = null;
  const close = (): void => {
    clearTimer();
    listeners?.abort();
    attended = null;
    conceal();
  };
  const pressHold = (event: KeyboardEvent): void => {
    if (event.key !== HOLD_KEY) return;
    event.preventDefault(); // alone it would open the browser's menu
    holdKeyDown = true;
    if (!root.hidden) setHeld(true);
  };
  const release = (): void => {
    holdKeyDown = false;
    if (!held) return;
    setHeld(false);
    if (!isAttended()) close();
  };
  const releaseHold = (event: KeyboardEvent): void => {
    if (event.key !== HOLD_KEY) return;
    event.preventDefault();
    release();
  };
  /** The cursor going elsewhere on the panel ends what the focus opened, as it does a tooltip. */
  const leaveFocused = ({ target }: MouseEvent): void => {
    if (held || attended?.by !== ':focus-visible') return;
    if (!(target instanceof Node && attended.socket.contains(target))) close();
  };
  const attend = (socket: HTMLElement, by: Attended['by']): void => {
    close();
    attended = { socket, by, rested: false };
    listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener('keydown', pressHold, { capture: true, signal });
    window.addEventListener('keyup', releaseHold, { capture: true, signal });
    window.addEventListener('blur', release, { signal });
    panel.addEventListener('mouseover', leaveFocused, { signal });
  };
  const open = (): void => {
    if (attended === null) return;
    attended.rested = true;
    const model = models.get(attended.socket);
    if (model === undefined) return;
    paint(model);
    setHidden(root, false);
    place();
    setHeld(holdKeyDown);
  };
  return {
    update(socket, model): void {
      if (model === null) models.delete(socket);
      else models.set(socket, model);
      if (attended?.socket !== socket) return;
      // A panel hidden or repainted under a still cursor sends no leave.
      if (!held && !isAttended()) close();
      else if (model === null) conceal();
      else if (!root.hidden) paint(model);
      else if (attended.rested) open();
    },
    watch(socket): void {
      const follow = (event: MouseEvent): void => {
        at = { x: event.clientX, y: event.clientY };
        holdKeyDown = event.altKey;
        if (attended?.socket === socket && !root.hidden) place();
      };
      socket.addEventListener('mouseenter', (event) => {
        if (held) return;
        attend(socket, ':hover');
        follow(event);
        timer = setTimeout(open, TIP_DELAY_MS);
      });
      socket.addEventListener('mousemove', (event) => {
        if (!held) follow(event);
      });
      socket.addEventListener('mouseleave', () => {
        if (!held) close();
      });
      socket.addEventListener('mousedown', close);
      socket.addEventListener('focus', () => {
        if (held || !socket.matches(':focus-visible')) return;
        attend(socket, ':focus-visible');
        const box = socket.getBoundingClientRect();
        at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        holdKeyDown = false;
        open();
      });
      socket.addEventListener('blur', () => {
        if (!held && attended?.by === ':focus-visible') close();
      });
    },
    close,
  };
}
