import { formatMessage, messages } from '@open-northland/i18n';
import { FIGURE, GLYPH } from '@open-northland/ui/icons';
import { element, onPress, setClass, setStyleVar, setTip } from '@open-northland/ui/parts/dom';
import { createFigureOverlay } from '@open-northland/ui/parts/figure-overlay';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { meterStops } from '@open-northland/ui/parts/meter-row';
import type { GroupBagGood, GroupMemberModel } from '../../details-panel/model/index.js';
import type { FigureSlot } from '../../figures/live-figures.js';
import {
  createFigureWell,
  type FigureWell,
  FigureWellSlots,
  markDrawnWells,
  showInWell,
  type WellFigureFit,
} from '../figure-well.js';

/** One size of the roster's wells: its class (foundation.css `.on-roster`, which holds the design px),
 *  the wells to a row, how a well draws its person over the three bars on its floor, and the box of a bag
 *  good's badge. A vehicle fits itself to its double-width well. */
interface WellSize {
  readonly className: string;
  readonly columns: number;
  readonly fit: WellFigureFit;
  readonly badgePx: number;
}
const LARGE_WELLS: WellSize = {
  className: 'on-roster--large',
  columns: 6,
  fit: { zoom: 0.76, feetInset: 12 },
  badgePx: 12,
};
const PLAIN_WELLS: WellSize = {
  className: 'on-roster--plain',
  columns: 8,
  fit: { zoom: 0.62, feetInset: 12 },
  badgePx: 11,
};
const COMPACT_WELLS: WellSize = {
  className: 'on-roster--compact',
  columns: 10,
  fit: { zoom: 0.46, feetInset: 9 },
  badgePx: 8,
};
const VEHICLE_SPAN = 2;
/** The most members a group shows in large wells, four rows of them, and in plain ones: a bigger army
 *  turns compact to stay a few rows tall. */
const LARGE_WELLS_UP_TO = 24;
const PLAIN_WELLS_UP_TO = 99;

function wellSizeOf(members: number): WellSize {
  if (members <= LARGE_WELLS_UP_TO) return LARGE_WELLS;
  return members <= PLAIN_WELLS_UP_TO ? PLAIN_WELLS : COMPACT_WELLS;
}

/** Grid rows attached beyond each edge of the roster's view, so a wheel turn shows built wells at once. */
const ROW_MARGIN = 2;

/** The roster's grid order and each member's row in it. */
export interface RosterLayout {
  readonly members: readonly GroupMemberModel[];
  readonly rowOf: readonly number[];
  readonly rows: number;
}

/** Walk `members` in grid order, handing each its row, and answer the rows they fill. A vehicle that
 *  would cross a row's end waits while the members after it fill the row, then opens the next one, so a
 *  mixed list leaves no empty well before its last row. */
function walkRoster(
  members: readonly GroupMemberModel[],
  columns: number,
  visit: ((member: GroupMemberModel, row: number) => void) | null,
): number {
  // Allocated only when a vehicle has to wait.
  let waiting: GroupMemberModel[] | null = null;
  let row = -1;
  let free = 0;
  const place = (member: GroupMemberModel, span: number): void => {
    if (span > free) {
      row += 1;
      free = columns;
    }
    free -= span;
    visit?.(member, row);
  };
  for (const member of members) {
    const vehicle = member.look === 'vehicle';
    if (vehicle && free > 0 && free < VEHICLE_SPAN) {
      waiting ??= [];
      waiting.push(member);
      continue;
    }
    place(member, vehicle ? VEHICLE_SPAN : 1);
    while (waiting !== null && waiting.length > 0 && (free === 0 || free >= VEHICLE_SPAN))
      place(waiting.shift() as GroupMemberModel, VEHICLE_SPAN);
  }
  for (const member of waiting ?? []) place(member, VEHICLE_SPAN);
  return row + 1;
}

export function layRoster(members: readonly GroupMemberModel[], columns: number): RosterLayout {
  const order: GroupMemberModel[] = [];
  const rowOf: number[] = [];
  const rows = walkRoster(members, columns, (member, row) => {
    order.push(member);
    rowOf.push(row);
  });
  return { members: order, rowOf, rows };
}

/** The rows {@link layRoster} would fill, without building the layout. */
export function rosterRows(members: readonly GroupMemberModel[], columns: number): number {
  return walkRoster(members, columns, null);
}

/** A grid row's height and the gap under it, in design px. */
export interface RosterPitch {
  readonly row: number;
  readonly gap: number;
}

/** The rows a roster scrolled to `scrollTop` shows at least in part, `viewRows` tall, first and last;
 *  the arithmetic of a row's offset against the scroll box, so no frame reads the layout. */
export function rowsInView(
  pitch: RosterPitch,
  viewRows: number,
  scrollTop: number,
): { readonly first: number; readonly last: number } {
  const step = pitch.row + pitch.gap;
  // Unstyled (the roster is not on the page yet): every row counts as shown.
  if (step <= 0) return { first: 0, last: Number.MAX_SAFE_INTEGER };
  const bottom = scrollTop + viewRows * pitch.row + Math.max(0, viewRows - 1) * pitch.gap;
  // A row shows when its top is above the view's bottom and its bottom below the view's top.
  const first = Math.max(0, Math.floor((scrollTop - pitch.row) / step) + 1);
  const last = Math.ceil(bottom / step) - 1;
  return { first, last };
}

/** Make `nodes` the children of `parent` in order, moving only the ones out of place: a member that
 *  changed kind or a scroll by a row moves a few wells, and every other well keeps its layout box,
 *  which replacing the children would tear down and build again. */
export function layChildren(parent: Element, nodes: readonly Element[]): void {
  const kept = new Set(nodes);
  for (const child of [...parent.children]) if (!kept.has(child)) child.remove();
  let at = parent.firstElementChild;
  for (const node of nodes) {
    // The node here is wanted further on, as when a member moved down the list: it leaves until its
    // place comes, instead of every node before that place moving up past it.
    if (at !== null && node !== at && node === at.nextElementSibling) {
      at.remove();
      at = node;
    }
    if (node === at) at = node.nextElementSibling;
    else parent.insertBefore(node, at);
  }
}

/** Ms a press waits for a second one before it selects the member alone, so a double press can bring the
 *  member into view without the panel giving way under the cursor first. Shorter than the platforms'
 *  double-click default, which would make every single press feel late. */
export const SELECT_ONLY_DELAY_MS = 300;

/** What a press on a member's well does. */
export type MemberPress = 'only' | 'centre' | 'drop' | 'kind';

export function memberPress(
  event: Pick<MouseEvent, 'detail' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
): MemberPress {
  if (event.shiftKey) return 'drop';
  if (event.ctrlKey || event.metaKey) return 'kind';
  return event.detail >= 2 ? 'centre' : 'only';
}

interface RosterWell {
  readonly well: FigureWell;
  readonly bag: HTMLElement;
  member: GroupMemberModel;
  /** The member as its bars and tooltip last showed it; a rebuild skips a well whose member held. */
  shown: GroupMemberModel | null;
}

const sameBag = (a: readonly GroupBagGood[], b: readonly GroupBagGood[]): boolean =>
  a.length === b.length &&
  a.every((good, i) => {
    const other = b[i];
    return good.goodId === other?.goodId && good.label === other.label && good.count === other.count;
  });

const sameShown = (a: GroupMemberModel, b: GroupMemberModel): boolean =>
  a.healthPct === b.healthPct &&
  a.needs?.hungerPct === b.needs?.hungerPct &&
  a.needs?.fatiguePct === b.needs?.fatiguePct &&
  a.name === b.name &&
  a.kindLabel === b.kindLabel &&
  sameBag(a.bag, b.bag);

/** Fill one of a well's bars to `pct`, which may pass 100 (foundation.css `.on-roster__bar`). */
function fillBar(well: HTMLElement, name: '--health' | '--hunger' | '--fatigue', pct: number): void {
  const stops = meterStops(pct);
  setStyleVar(well, name, stops.level);
  setStyleVar(well, `${name}-surplus`, stops.surplus);
}

/** The selected members as live wells, health, hunger and fatigue lines under each and a badge for each good
 *  in its bag; past the row cap the grid scrolls in place. Only the wells in view are painted. */
export interface MemberRoster {
  readonly element: HTMLElement;
  /** Show `members`, the tab's share of `group`; the well size follows the whole group, so a tab switch
   *  keeps it. */
  update(members: readonly GroupMemberModel[], group: readonly GroupMemberModel[]): void;
  /** The rows the whole group fills, the most the grid needs in any tab. */
  groupRows(): number;
  /** Show `rows` grid rows; the rest of the members scroll. */
  setRows(rows: number): void;
  /** The wells in view, for the panel's figure painter; re-measured only after a scroll, a relist or a
   *  resize. */
  figureSlots(): readonly FigureSlot[];
  /** After the figures' paint: mark the wells drawn and copy the `repainted` canvases onto the
   *  roster's figure canvas. */
  markDrawn(drawn: ReadonlySet<number>, repainted: ReadonlySet<HTMLCanvasElement>): void;
  /** The grid moved or changed size: the wells in view are measured again on the next frame. */
  invalidate(): void;
  /** The member under the cursor, whose ring the map lights; null while the cursor is elsewhere. */
  hovered(): number | null;
  /** The panel hid: a press still waiting to select its member is dropped, and nothing is hovered. */
  reset(): void;
}

/**
 * The roster holds a well only for the members in and near its view, between two spacers that span the
 * rows above and below, so the grid keeps the whole list's scroll height while a big army costs the
 * page, its style passes and its hit tests a few rows of wells. Each spacer spans whole rows, so the
 * attached wells take the grid places they would take in the full list.
 */
export function createMemberRoster(
  onMember: (member: GroupMemberModel, press: MemberPress) => void,
  icons: GoodIconPainter,
): MemberRoster {
  let size = PLAIN_WELLS;
  const root = element('div', `on-roster ${size.className}`);
  // The wells paint off the page; this canvas over them shows their copies.
  const figures = createFigureOverlay('on-roster__figures');
  const padTop = element('i', 'on-roster__pad');
  const padBottom = element('i', 'on-roster__pad');
  /** The wells built for members still in the group, attached or not. */
  const wells = new Map<number, RosterWell>();
  const slots = new FigureWellSlots();
  /** The tab's members in grid order, each one's row, and the rows they fill. */
  let listed: readonly GroupMemberModel[] = [];
  let rowOf: readonly number[] = [];
  let listedRows = 0;
  /** The attached rows, both ends inclusive. */
  let attached = { first: 0, last: -1 };
  let viewRows = 0;
  let scrollTop = 0;
  /** The next relist reads the box's scroll, which a hidden roster lost; otherwise scrolls keep it. */
  let rescroll = true;
  let pitch: RosterPitch | null = null;
  let shownKey = '';
  let inView: readonly FigureWell[] = [];
  /** The in-view wells' slots as last measured, and the device scale they were measured at. */
  let measuredSlots: readonly FigureSlot[] | null = null;
  let measuredRatio = 0;
  let stale = true;
  /** The attached wells moved, so the figure canvas is placed and filled again after the next paint. */
  let figuresStale = true;
  /** The wells laid in the grid, in grid order. */
  let attachedWells: readonly FigureWell[] = [];
  let pending: { readonly id: number; readonly timer: ReturnType<typeof setTimeout> } | null = null;
  let hovered: number | null = null;
  let groupRows = 0;
  let shownCopy: ReturnType<typeof messages>['hud'] | null = null;

  const settle = (): void => {
    if (pending === null) return;
    clearTimeout(pending.timer);
    pending = null;
  };
  const press = (entry: RosterWell, event: MouseEvent): void => {
    const kind = memberPress(event);
    settle();
    if (kind !== 'only') {
      onMember(entry.member, kind);
      return;
    }
    const id = entry.member.id;
    pending = {
      id,
      timer: setTimeout(() => {
        pending = null;
        onMember(entry.member, 'only');
      }, SELECT_ONLY_DELAY_MS),
    };
  };

  const paintBag = (entry: RosterWell, goods: readonly GroupBagGood[]): void => {
    const px = size.badgePx;
    entry.bag.innerHTML = goods.map(() => goodIconMarkup(px)).join('');
    const frames = entry.bag.querySelectorAll<HTMLElement>('.on-good__frame');
    goods.forEach(({ goodId }, i) => {
      const frame = frames[i];
      if (frame !== undefined) icons(frame, goodId, px);
    });
  };

  /** Write the well's bars, badges and tooltip when its member's shown values changed. */
  const writeWell = (entry: RosterWell): void => {
    const { well, member } = entry;
    const { shown } = entry;
    if (shown !== null && sameShown(shown, member)) return;
    entry.shown = member;
    const copy = messages().hud.groupPanel;
    const hud = messages().hud;
    const { healthPct, needs } = member;
    setClass(well.node, 'on-roster__well--no-health', healthPct === null);
    setClass(well.node, 'on-roster__well--no-needs', needs === null);
    if (healthPct !== null) fillBar(well.node, '--health', healthPct);
    if (needs !== null) {
      fillBar(well.node, '--hunger', needs.hungerPct);
      fillBar(well.node, '--fatigue', needs.fatiguePct);
    }
    if (shown === null || !sameBag(shown.bag, member.bag)) paintBag(entry, member.bag);
    const meter = (label: string, pct: number): string => formatMessage(copy.memberMeter, { label, pct });
    const meters = [
      ...(healthPct === null ? [] : [meter(hud.health, healthPct)]),
      ...(needs === null ? [] : [meter(hud.hunger, needs.hungerPct), meter(hud.sleep, needs.fatiguePct)]),
    ];
    const who = formatMessage(copy.memberTooltip, { name: member.name, type: member.kindLabel });
    const bag = member.bag.map(({ label, count }) =>
      count === 1 ? label : formatMessage(copy.memberBagGood, { good: label, count }),
    );
    const lines = [who, meters.join(' · '), bag.join(' · '), copy.memberHint];
    setTip(well.node, lines.filter((line) => line !== '').join('\n'));
  };

  const wellOf = (member: GroupMemberModel): RosterWell => {
    // A known well keeps the member the last update gave it; `listed` may hold an older model.
    const known = wells.get(member.id);
    if (known !== undefined) {
      return known;
    }
    const vehicle = member.look === 'vehicle';
    const well = createFigureWell(
      `on-seat-well on-roster__well${vehicle ? ' on-roster__well--vehicle' : ''}`,
      size.fit,
    );
    // The figure is painted off the page and copied onto the roster's canvas; a canvas left in the
    // document would make each paint bring the page's style up to date first.
    well.canvas.remove();
    well.glyph.innerHTML = vehicle ? GLYPH.wheel : FIGURE.man;
    const bag = element('span', 'on-roster__bag');
    well.node.append(
      element('i', 'on-roster__bar on-roster__bar--health'),
      element('i', 'on-roster__bar on-roster__bar--hunger'),
      element('i', 'on-roster__bar on-roster__bar--fatigue'),
      bag,
    );
    const entry: RosterWell = { well, bag, member, shown: null };
    onPress(well.node, (event) => press(entry, event));
    well.node.addEventListener('mouseenter', () => {
      hovered = entry.member.id;
    });
    well.node.addEventListener('mouseleave', () => {
      if (hovered === entry.member.id) hovered = null;
    });
    showInWell(well, member.id);
    wells.set(member.id, entry);
    return entry;
  };

  /** The grid's row pitch from its styles, read again when the well size changes; not kept while the
   *  roster is off the page and unstyled. */
  const pitchOf = (): RosterPitch => {
    if (pitch !== null) return pitch;
    const style = getComputedStyle(root);
    const read = {
      row: Number.parseFloat(style.gridAutoRows) || 0,
      gap: Number.parseFloat(style.rowGap) || 0,
    };
    if (read.row > 0) pitch = read;
    return read;
  };
  /** The scroll a list of `listedRows` rows can hold: a shorter list clamps it, as the browser does. */
  const heightOf = (rows: number): number => {
    const { row, gap } = pitchOf();
    return rows * row + Math.max(0, rows - 1) * gap;
  };
  const clampedScroll = (): number =>
    Math.min(scrollTop, Math.max(0, heightOf(listedRows) - heightOf(viewRows)));
  const updateMore = (): void => {
    setClass(root, 'on-roster--more', clampedScroll() + heightOf(viewRows) < heightOf(listedRows) - 1);
  };
  const spanRows = (pad: HTMLElement, rows: number): HTMLElement | null => {
    if (rows <= 0) return null;
    const span = `span ${rows}`;
    if (pad.style.gridRow !== span) pad.style.gridRow = span;
    return pad;
  };

  /** Attach the wells of the rows in and near the view; `relisted` lays them again although the rows
   *  held. */
  const attach = (relisted: boolean): void => {
    const view = rowsInView(pitchOf(), viewRows, clampedScroll());
    const first = Math.max(0, view.first - ROW_MARGIN);
    const last = Math.min(listedRows - 1, view.last + ROW_MARGIN);
    if (!relisted && first === attached.first && last === attached.last) return;
    attached = { first, last };
    const nodes: HTMLElement[] = [];
    const top = spanRows(padTop, first);
    if (top !== null) nodes.push(top);
    const laid: FigureWell[] = [];
    listed.forEach((member, index) => {
      const row = rowOf[index] as number;
      if (row < first || row > last) return;
      const entry = wellOf(member);
      const { well } = entry;
      // An icon that loads while its well is off the page is never painted, so a well coming back is
      // written whole.
      if (well.node.parentElement !== root) {
        entry.shown = null;
        writeWell(entry);
      }
      laid.push(well);
      nodes.push(well.node);
    });
    attachedWells = laid;
    const bottom = spanRows(padBottom, listedRows - last - 1);
    if (bottom !== null) nodes.push(bottom);
    // A longer list's figure canvas would hold the box's scrollbar, and so the wells' width, until the
    // next paint lays it again.
    if (relisted) figures.canvas.style.height = '0';
    nodes.push(figures.canvas);
    // Laying a well again drops its focus; hand it back without moving the scroll.
    const focused = document.activeElement;
    layChildren(root, nodes);
    if (focused instanceof HTMLElement && focused !== document.activeElement && root.contains(focused))
      focused.focus({ preventScroll: true });
    // A well detached under the cursor gets no mouseleave, so its hover ends here.
    if (hovered !== null && !root.contains(wells.get(hovered)?.well.node ?? null)) hovered = null;
    stale = true;
    figuresStale = true;
  };

  root.addEventListener(
    'scroll',
    () => {
      scrollTop = root.scrollTop;
      // The figure canvas scrolls with the wells; only a re-attach (which marks it) lays it again.
      attach(false);
      stale = true;
      updateMore();
    },
    { passive: true },
  );

  return {
    element: root,
    update(members, group): void {
      const key = members.map((member) => member.id).join(',');
      const nextSize = wellSizeOf(group.length);
      groupRows = rosterRows(group, nextSize.columns);
      if (nextSize !== size) {
        // A well's figure fit is fixed when it is made, so another size starts from new wells.
        root.classList.replace(size.className, nextSize.className);
        size = nextSize;
        pitch = null;
        settle();
        hovered = null;
        for (const entry of wells.values()) entry.well.node.remove();
        wells.clear();
        shownKey = '';
      }
      const hud = messages().hud;
      // Another language words every tooltip anew.
      if (hud !== shownCopy) {
        shownCopy = hud;
        for (const entry of wells.values()) entry.shown = null;
      }
      if (key !== shownKey) {
        shownKey = key;
        if (rescroll) scrollTop = root.scrollTop;
        rescroll = false;
        const live = new Set(members.map((member) => member.id));
        for (const [id, entry] of wells) {
          if (live.has(id)) continue;
          if (pending?.id === id) settle();
          if (hovered === id) hovered = null;
          entry.well.node.remove();
          wells.delete(id);
        }
        const layout = layRoster(members, size.columns);
        // A member's look is fixed by its id, so the layout holds until the ids change.
        listed = layout.members;
        rowOf = layout.rowOf;
        listedRows = layout.rows;
        // A shorter list clamps the box's scroll; the next rows follow the clamped offset.
        scrollTop = clampedScroll();
        attach(true);
        updateMore();
      }
      for (const member of members) {
        const entry = wells.get(member.id);
        if (entry === undefined) continue;
        entry.member = member;
        if (entry.well.node.parentElement === root) writeWell(entry);
      }
    },
    groupRows: () => groupRows,
    setRows(rows): void {
      if (rows === viewRows) return;
      viewRows = rows;
      setStyleVar(root, '--roster-rows', String(rows));
      attach(false);
      stale = true;
      figuresStale = true;
      updateMore();
    },
    figureSlots(): readonly FigureSlot[] {
      if (stale) {
        stale = false;
        const view = rowsInView(pitchOf(), viewRows, clampedScroll());
        const shown: FigureWell[] = [];
        listed.forEach((member, index) => {
          const row = rowOf[index] as number;
          const entry = row >= view.first && row <= view.last ? wells.get(member.id) : undefined;
          if (entry !== undefined) shown.push(entry.well);
        });
        inView = shown;
        measuredSlots = null;
      }
      // Measured again only after a change, on another display or until the wells are laid out:
      // measuring reads the layout, which the frame's HUD writes have dirtied by now.
      if (measuredSlots === null || measuredSlots.length === 0 || measuredRatio !== devicePixelRatio) {
        // Another device scale resizes the wells' canvases, so the figure canvas is laid again too.
        if (measuredRatio !== devicePixelRatio) figuresStale = true;
        measuredSlots = slots.of(inView);
        measuredRatio = devicePixelRatio;
      }
      return measuredSlots;
    },
    markDrawn: (drawn, repainted) => {
      markDrawnWells(inView, drawn);
      if (figuresStale) {
        figuresStale = false;
        figures.place(attachedWells);
      } else figures.copy(repainted);
    },
    invalidate(): void {
      stale = true;
      figuresStale = true;
      updateMore();
    },
    hovered: () => hovered,
    reset(): void {
      settle();
      hovered = null;
      // A hidden roster loses its scroll, so the next showing lays the list again from the box's own.
      shownKey = '';
      rescroll = true;
    },
  };
}
