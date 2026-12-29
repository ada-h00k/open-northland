import { TICKS_PER_SECOND } from '@open-northland/sim';
import { removeAttribute, setAttribute, setClass } from '@open-northland/ui/parts/dom';
import type { GoodIconPainter } from '@open-northland/ui/parts/good-slot';
import type { ShortGood } from '../../summary/shortages.js';

/**
 * A stock counter's picture: the goods' own icons, up to three of the goods there is most of. A good that
 * runs short comes in and is ringed. A group with nothing on hand shows one dark icon.
 */

interface Place {
  /** Design px of the box the good's icon is sized for, and the box's middle in the picture. */
  readonly box: number;
  readonly x: number;
  readonly y: number;
}

/** Design px of every picture's height, and of the width of one good's and of several goods'. */
const PICTURE_H = 24;
const ONE_GOOD_W = 21;
const GOODS_W = 25;

/** Where the goods stand by how many the picture holds, from the back to the front. */
const ARRANGEMENTS: readonly (readonly Place[])[] = [
  [{ box: 24, x: ONE_GOOD_W / 2, y: PICTURE_H / 2 }],
  [
    { box: 21, x: 8, y: 9 },
    { box: 20, x: 17, y: 15 },
  ],
  [
    { box: 20, x: 8, y: 8 },
    { box: 19, x: 18, y: 8 },
    { box: 18, x: 13, y: 18 },
  ],
];
const MOST_PLACES = ARRANGEMENTS.length;

export const stockPictureWidth = (oneIcon: boolean): number => (oneIcon ? ONE_GOOD_W : GOODS_W);

/** What a good must beat to take the place of one already shown: a quarter more and two units, so that two
 *  stocks of about one size do not keep changing places. */
const KEEP_FACTOR = 1.25;
const KEEP_UNITS = 2;

/** How long a good that ran out keeps its place, dark: one that comes and goes by the unit would else have the
 *  others move about. Approximation. */
const EMPTY_LINGER_TICKS = 15 * TICKS_PER_SECOND;

export interface PicturedGood {
  readonly goodId: string;
  readonly amount: number;
}

/** A good in the picture and the last tick some of it was on hand. */
interface ShownGood {
  readonly goodId: string;
  readonly heldAt: number;
}

/**
 * The goods to picture at `tick`: the short ones, the most pressing first, then those there is most of, the
 * listed order on a tie. A good among the `shown` keeps its place while it is picked. `pinned` is always in,
 * and with nothing else to show one good stands for the group.
 */
export function pickGoods(
  shown: readonly ShownGood[],
  goods: readonly PicturedGood[],
  short: readonly ShortGood[],
  tick: number,
  pinned: string | null = null,
): readonly ShownGood[] {
  const heldAt = new Map(shown.map((good) => [good.goodId, good.heldAt]));
  const weightOf = ({ goodId, amount }: PicturedGood): number =>
    heldAt.has(goodId) ? amount * KEEP_FACTOR + KEEP_UNITS : amount;
  const lingers = (goodId: string): boolean => {
    const since = heldAt.get(goodId);
    return since !== undefined && tick >= since && tick - since < EMPTY_LINGER_TICKS;
  };
  const listed = new Set(goods.map(({ goodId }) => goodId));
  const wanted = new Set([
    ...(pinned !== null && listed.has(pinned) ? [pinned] : []),
    ...short.flatMap(({ goodId }) => (listed.has(goodId) ? [goodId] : [])),
    ...goods
      .filter(({ goodId, amount }) => amount > 0 || lingers(goodId))
      .sort((a, b) => weightOf(b) - weightOf(a))
      .map(({ goodId }) => goodId),
  ]);
  const standIn = shown.find(({ goodId }) => listed.has(goodId))?.goodId ?? goods[0]?.goodId;
  if (wanted.size === 0 && standIn !== undefined) wanted.add(standIn);

  const picked = [...wanted].slice(0, MOST_PLACES);
  const kept = shown.slice(0, picked.length).map(({ goodId }) => goodId);
  const coming = picked.filter((goodId) => !kept.includes(goodId));
  const amounts = new Map(goods.map(({ goodId, amount }) => [goodId, amount]));
  return picked.flatMap((_, place) => {
    const held = kept[place];
    const goodId = held !== undefined && picked.includes(held) ? held : coming.shift();
    if (goodId === undefined) return [];
    const inStock = (amounts.get(goodId) ?? 0) > 0;
    return [{ goodId, heldAt: inStock ? tick : (heldAt.get(goodId) ?? Number.NEGATIVE_INFINITY) }];
  });
}

export interface StockPictureView {
  readonly element: HTMLElement;
  show(goods: readonly PicturedGood[], short: readonly ShortGood[], tick: number): void;
}

/** A picture as wide as `oneIcon` says, however many goods it holds, so the counter keeps its width. */
export function createStockPicture(
  paintGood: GoodIconPainter,
  { oneIcon, pinned }: { readonly oneIcon: boolean; readonly pinned: string | null },
): StockPictureView {
  const element = document.createElement('span');
  element.className = 'on-bar__stock';
  element.setAttribute('aria-hidden', 'true');
  const width = stockPictureWidth(oneIcon);
  Object.assign(element.style, { width: `${width}px`, height: `${PICTURE_H}px` });
  let shown: readonly ShownGood[] = [];
  let places: readonly HTMLElement[] = [];
  let painted: readonly string[] = [];

  const arrange = (arrangement: readonly Place[]): void => {
    places = arrangement.map(({ x, y }) => {
      const place = document.createElement('span');
      place.className = 'on-bar__good';
      // One good stands in the middle of a picture made for several.
      const left = arrangement.length === 1 ? width / 2 : x;
      Object.assign(place.style, { left: `${left}px`, top: `${y}px` });
      return place;
    });
    element.replaceChildren(...places);
    painted = [];
  };

  const paint = (place: HTMLElement, goodId: string, box: number): void => {
    // A new frame each time: the painter may still be filling the last one.
    const frame = document.createElement('i');
    frame.className = 'on-good__frame';
    place.replaceChildren(frame);
    paintGood(frame, goodId, box);
  };

  return {
    element,
    show: (goods, short, tick) => {
      shown = pickGoods(shown, goods, short, tick, pinned);
      const arrangement = ARRANGEMENTS[shown.length - 1] ?? [];
      if (places.length !== arrangement.length) arrange(arrangement);
      shown.forEach(({ goodId, heldAt }, i) => {
        const place = places[i];
        const box = arrangement[i]?.box;
        if (place === undefined || box === undefined) return;
        if (painted[i] !== goodId) paint(place, goodId, box);
        const level = short.find((good) => good.goodId === goodId)?.shortage.level;
        if (level === undefined) removeAttribute(place, 'data-level');
        else setAttribute(place, 'data-level', level);
        setClass(place, 'on-bar__good--none', heldAt !== tick && level === undefined);
      });
      painted = shown.map(({ goodId }) => goodId);
    },
  };
}
