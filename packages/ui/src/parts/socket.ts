import { GLYPH } from '../icons.js';
import type { BundleCard, BundleCardModel } from './bundle-card.js';
import {
  button,
  element,
  setAttribute,
  setCardTip,
  setClass,
  setDisabled,
  setHidden,
  setStyleVar,
  setTip,
} from './dom.js';
import { type GoodIconPainter, goodIconMarkup } from './good-slot.js';

/** A worn item under half its life shows its wear fill amber, under a quarter red. */
export const SOCKET_WEARING_BELOW_PCT = 50;
export const SOCKET_WORN_BELOW_PCT = 25;

export type SocketWearTone = 'fresh' | 'wearing' | 'worn';

function socketWearTone(wearPct: number): SocketWearTone {
  if (wearPct < SOCKET_WORN_BELOW_PCT) return 'worn';
  return wearPct < SOCKET_WEARING_BELOW_PCT ? 'wearing' : 'fresh';
}
/** Design px of the good icon in a 30 px socket (foundation.css). */
export const SOCKET_ICON_PX = 23;

/** Fill the well `face` from the bottom to the life left, in its tone; null for a good that does not wear. */
export function setSocketWear(face: HTMLElement, wear: HTMLElement | null, wearPct: number | null): void {
  if (wear !== null) {
    setHidden(wear, wearPct === null);
    setStyleVar(wear, '--value', `${wearPct ?? 0}%`);
  }
  const tone = wearPct === null ? 'fresh' : socketWearTone(wearPct);
  setClass(face, 'on-socket--wearing', tone === 'wearing');
  setClass(face, 'on-socket--worn', tone === 'worn');
}

/** How a socket shows a bundle behind its icon: its food fills the right half of the well, the goods packed
 *  with it the left, a column each, and a card beside the panel lists its places. */
export interface SocketBundle {
  readonly foodPct: number;
  readonly besidePcts: readonly number[];
  readonly card: BundleCardModel;
}

interface SocketBase {
  /** A slot the picker cannot fill (a woman's, a child's, a fighter's stray tool): faded, announced
   *  as disabled, a press does nothing. */
  readonly inert: boolean;
  readonly label: string;
  readonly tooltip: string;
}

export type SocketModel =
  | (SocketBase & {
      readonly kind: 'empty';
      /** The line glyph of what goes here; null for a bag cell, which takes anything. */
      readonly ghost: string | null;
    })
  | (SocketBase & {
      readonly kind: 'item';
      readonly goodId: string | undefined;
      /** The life left in percent, null for a good that does not wear. */
      readonly wearPct: number | null;
      /** Absent for any good but a bundle. */
      readonly bundle?: SocketBundle | undefined;
      /** The share of a pause before the next use still to run, in percent; null or absent when ready. */
      readonly cooldownPct?: number | null;
      /** The × that takes the item off, null when it cannot come off. */
      readonly removeLabel: string | null;
    });

export interface SocketOptions {
  /** A hero's fixed arms: an inert socket with a lock badge where the × would be. */
  readonly fixed?: boolean;
  /** A bag cell: a dashed rim while empty. */
  readonly bag?: boolean;
  readonly icons?: GoodIconPainter;
  /** The panel's card for what a bundle holds, shown in the stead of the tooltip. */
  readonly card?: BundleCard;
  readonly onPress?: () => void;
  readonly onRemove?: () => void;
}

/** One 30 px equipment socket: a ghost glyph when empty, else the good over its wear fill (the well
 *  filled from the bottom to the life left), with a small × at the corner on hover or focus. */
export interface Socket {
  readonly element: HTMLElement;
  update(model: SocketModel): void;
}

export function createSocket(options: SocketOptions): Socket {
  const fixed = options.fixed === true;
  const root = element('span', 'on-socket-group');
  const face = fixed ? element('span', 'on-socket on-socket--fixed') : button('on-socket');
  if (options.bag === true) face.classList.add('on-socket--bag');
  root.append(face);
  if (fixed) root.append(element('span', 'on-socket__lock', GLYPH.lock));
  const off = fixed ? null : button('on-socket__off', GLYPH.close);
  if (off !== null) {
    root.append(off);
    off.addEventListener('click', () => options.onRemove?.());
  }
  if (!fixed) face.addEventListener('click', () => options.onPress?.());

  options.card?.watch(face);

  let shown = '';
  let wear: HTMLElement | null = null;
  let cooldown: HTMLElement | null = null;
  let halves: HTMLElement | null = null;
  const paintHalves = ({ besidePcts, foodPct }: SocketBundle): void => {
    if (halves === null) {
      halves = element('span', 'on-socket__halves');
      face.prepend(halves);
    }
    const count = besidePcts.length + 1;
    while (halves.childElementCount < count) halves.append(element('i', ''));
    while (halves.childElementCount > count) halves.firstElementChild?.remove();
    [...besidePcts, foodPct].forEach((pct, i) => {
      const fill = halves?.children[i];
      if (!(fill instanceof HTMLElement)) return;
      setStyleVar(fill, '--value', `${pct}%`);
      setClass(fill, 'on-socket__half--food', i === count - 1);
    });
  };
  const paint = (model: SocketModel): void => {
    const key = model.kind === 'empty' ? `empty:${model.ghost ?? ''}` : `item:${model.goodId ?? ''}`;
    if (key === shown) return;
    shown = key;
    halves = null;
    if (model.kind === 'empty') {
      face.innerHTML = model.ghost ?? '';
      wear = null;
      cooldown = null;
      return;
    }
    face.innerHTML = `<i class="on-socket__wear"></i>${goodIconMarkup(SOCKET_ICON_PX)}<i class="on-socket__cooldown"></i>`;
    wear = face.querySelector('.on-socket__wear');
    cooldown = face.querySelector('.on-socket__cooldown');
    const frame = face.querySelector('.on-good__frame');
    if (model.goodId !== undefined && frame instanceof HTMLElement) {
      options.icons?.(frame, model.goodId, SOCKET_ICON_PX);
    }
  };

  return {
    element: root,
    update(model): void {
      paint(model);
      setClass(face, 'on-socket--empty', model.kind === 'empty');
      if (!fixed) setDisabled(face, model.inert);
      const bundle = model.kind === 'item' ? model.bundle : undefined;
      if (bundle === undefined) setTip(face, model.tooltip);
      else {
        setCardTip(face, model.tooltip);
        paintHalves(bundle);
      }
      options.card?.update(face, bundle?.card ?? null);
      setAttribute(face, 'aria-label', model.label);
      const wearPct = model.kind === 'item' ? model.wearPct : null;
      setSocketWear(face, wear, wearPct);
      const cooldownPct = model.kind === 'item' ? (model.cooldownPct ?? null) : null;
      if (cooldown !== null) {
        setHidden(cooldown, cooldownPct === null);
        setStyleVar(cooldown, '--value', `${cooldownPct ?? 0}%`);
      }
      setClass(face, 'on-socket--cooling', cooldownPct !== null);
      if (off !== null) {
        const removable = model.kind === 'item' && model.removeLabel !== null;
        setHidden(off, !removable);
        if (model.kind === 'item' && model.removeLabel !== null) {
          setAttribute(off, 'aria-label', model.removeLabel);
          setTip(off, model.removeLabel);
        }
      }
    },
  };
}
