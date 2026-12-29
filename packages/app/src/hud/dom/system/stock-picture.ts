import type { GoodIconPainter } from '@open-northland/ui/parts/good-slot';
import type { StockGroupId } from '../../summary/stock.js';

/**
 * A stock group's picture on the bar, laid out of the goods' own icons: one good that says it all, or a few
 * that together say "of all these". Our arrangement, drawn in whatever art the game shows its goods in.
 */

interface Layer {
  readonly good: string;
  /** Design px of the box the good's icon is sized for, and the box's middle in the picture. */
  readonly box: number;
  readonly x: number;
  readonly y: number;
}

interface StockPicture {
  readonly width: number;
  /** From the back to the front. */
  readonly layers: readonly Layer[];
}

/** Design px of every picture's height, and of the width of one good's and of several goods'. */
const PICTURE_H = 28;
const ONE_GOOD_W = 26;
const GOODS_W = 30;

const PICTURES: Readonly<Record<StockGroupId, StockPicture>> = {
  food: { width: ONE_GOOD_W, layers: [{ good: 'food_simple', box: 27, x: 13, y: 14 }] },
  mead: { width: ONE_GOOD_W, layers: [{ good: 'mead', box: 25, x: 13, y: 14 }] },
  spice: { width: ONE_GOOD_W, layers: [{ good: 'spice', box: 25, x: 13, y: 14 }] },
  beer: { width: ONE_GOOD_W, layers: [{ good: 'beer', box: 26, x: 13, y: 14 }] },
  crops: {
    width: GOODS_W,
    layers: [
      { good: 'wheat', box: 26, x: 10, y: 10 },
      { good: 'herb', box: 23, x: 21, y: 8 },
      { good: 'flour', box: 20, x: 18, y: 20 },
    ],
  },
  raw: {
    width: GOODS_W,
    layers: [
      { good: 'wood', box: 28, x: 13, y: 12 },
      { good: 'stone', box: 21, x: 22, y: 8 },
      { good: 'gold', box: 20, x: 9, y: 21 },
    ],
  },
  hides: {
    width: GOODS_W,
    layers: [
      { good: 'leather', box: 25, x: 10, y: 12 },
      { good: 'wool', box: 21, x: 20, y: 18 },
    ],
  },
  building: {
    width: GOODS_W,
    layers: [
      { good: 'pillar', box: 21, x: 9, y: 9 },
      { good: 'brick', box: 21, x: 21, y: 14 },
      { good: 'tile', box: 19, x: 10, y: 23 },
    ],
  },
  weapons: {
    width: GOODS_W,
    layers: [
      { good: 'sword_long', box: 28, x: 8, y: 14 },
      { good: 'bow_long', box: 28, x: 20, y: 14 },
    ],
  },
  armour: {
    width: GOODS_W,
    layers: [
      { good: 'armor_leather', box: 20, x: 21, y: 7 },
      { good: 'armor_chain', box: 24, x: 12, y: 18 },
    ],
  },
  equipment: {
    width: GOODS_W,
    layers: [
      { good: 'tool_iron', box: 25, x: 12, y: 10 },
      { good: 'shoes', box: 21, x: 22, y: 19 },
    ],
  },
  other: {
    width: GOODS_W,
    layers: [
      { good: 'potion_heal_big', box: 24, x: 8, y: 13 },
      { good: 'parchment', box: 23, x: 20, y: 18 },
    ],
  },
};

export const stockPictureWidth = (id: StockGroupId): number => PICTURES[id].width;

export function createStockPicture(id: StockGroupId, paintGood: GoodIconPainter): HTMLElement {
  const { width, layers } = PICTURES[id];
  const picture = document.createElement('span');
  picture.className = 'on-bar__stock';
  picture.setAttribute('aria-hidden', 'true');
  Object.assign(picture.style, { width: `${width}px`, height: `${PICTURE_H}px` });
  for (const { good, box, x, y } of layers) {
    const place = document.createElement('span');
    place.className = 'on-bar__layer';
    Object.assign(place.style, { left: `${x}px`, top: `${y}px` });
    const frame = document.createElement('i');
    frame.className = 'on-good__frame';
    place.append(frame);
    picture.append(place);
    paintGood(frame, good, box);
  }
  return picture;
}
