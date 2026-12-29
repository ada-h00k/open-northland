import { removeAttribute, setAttribute, setClass } from '@open-northland/ui/parts/dom';
import type { GoodIconPainter } from '@open-northland/ui/parts/good-slot';
import type { ShortGood } from '../../summary/shortages.js';

/**
 * A stock counter's picture: the goods' own icons, up to three of the goods there is most of. A good that
 * runs short comes in and is ringed; one with nothing on hand is faint.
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
  [{ box: 24, x: 10.5, y: 12 }],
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

const placesFor = (goods: number): number => Math.max(1, Math.min(MOST_PLACES, goods));

export const stockPictureWidth = (oneIcon: boolean): number => (oneIcon ? ONE_GOOD_W : GOODS_W);

/** What a good must beat to take the place of one already shown: a quarter more and two units, so that two
 *  stocks of about one size do not keep changing places. */
const KEEP_FACTOR = 1.25;
const KEEP_UNITS = 2;

export interface PicturedGood {
  readonly goodId: string;
  readonly amount: number;
}

/**
 * The good in each place: the short ones, the most pressing first, then those there is most of, the listed
 * order on a tie. `pinned` always has a place. A good that was `shown` keeps the place it had, and with none
 * left stays until a stocked one needs it.
 */
export function pickGoods(
  shown: readonly string[],
  goods: readonly PicturedGood[],
  short: readonly ShortGood[],
  pinned: string | null = null,
): readonly string[] {
  const listed = new Set(goods.map(({ goodId }) => goodId));
  const weightOf = ({ goodId, amount }: PicturedGood): number => {
    if (!shown.includes(goodId)) return amount > 0 ? amount : -1;
    return amount > 0 ? amount * KEEP_FACTOR + KEEP_UNITS : 0;
  };
  const wanted = new Set([
    ...(pinned !== null && listed.has(pinned) ? [pinned] : []),
    ...short.flatMap(({ goodId }) => (listed.has(goodId) ? [goodId] : [])),
    ...[...goods].sort((a, b) => weightOf(b) - weightOf(a)).map(({ goodId }) => goodId),
  ]);
  const places = placesFor(goods.length);
  const picked = [...wanted].slice(0, places);
  const coming = picked.filter((goodId) => !shown.slice(0, places).includes(goodId));
  return picked.map((_, place) => {
    const held = shown[place];
    return held !== undefined && picked.includes(held) ? held : (coming.shift() ?? '');
  });
}

export interface StockPictureView {
  readonly element: HTMLElement;
  show(goods: readonly PicturedGood[], short: readonly ShortGood[]): void;
}

export function createStockPicture(
  paintGood: GoodIconPainter,
  pinned: string | null = null,
): StockPictureView {
  const element = document.createElement('span');
  element.className = 'on-bar__stock';
  element.setAttribute('aria-hidden', 'true');
  element.style.height = `${PICTURE_H}px`;
  let shown: readonly string[] = [];
  let places: readonly HTMLElement[] = [];

  const arrange = (count: number): void => {
    element.style.width = `${stockPictureWidth(count === 1)}px`;
    places = (ARRANGEMENTS[count - 1] ?? []).map(({ x, y }) => {
      const place = document.createElement('span');
      place.className = 'on-bar__good';
      Object.assign(place.style, { left: `${x}px`, top: `${y}px` });
      return place;
    });
    element.replaceChildren(...places);
    shown = [];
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
    show: (goods, short) => {
      const count = placesFor(goods.length);
      if (places.length !== count) arrange(count);
      const picked = pickGoods(shown, goods, short, pinned);
      places.forEach((place, i) => {
        const goodId = picked[i];
        const box = ARRANGEMENTS[count - 1]?.[i]?.box;
        if (goodId === undefined || box === undefined) return;
        if (shown[i] !== goodId) paint(place, goodId, box);
        const level = short.find((good) => good.goodId === goodId)?.shortage.level;
        if (level === undefined) removeAttribute(place, 'data-level');
        else setAttribute(place, 'data-level', level);
        const amount = goods.find((good) => good.goodId === goodId)?.amount ?? 0;
        setClass(place, 'on-bar__good--none', amount === 0 && level === undefined);
      });
      shown = picked;
    },
  };
}
