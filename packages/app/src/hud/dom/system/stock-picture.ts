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
const PICTURE_H = 24;
const ONE_GOOD_W = 21;
const GOODS_W = 25;

const PICTURES: Readonly<Record<StockGroupId, StockPicture>> = {
  food: { width: ONE_GOOD_W, layers: [{ good: 'food_simple', box: 24, x: 10.5, y: 12 }] },
  mead: { width: ONE_GOOD_W, layers: [{ good: 'mead', box: 23, x: 10.5, y: 12 }] },
  spice: { width: ONE_GOOD_W, layers: [{ good: 'spice', box: 23, x: 10.5, y: 12 }] },
  beer: { width: ONE_GOOD_W, layers: [{ good: 'beer', box: 23, x: 10.5, y: 12 }] },
  crops: {
    width: GOODS_W,
    layers: [
      { good: 'wheat', box: 22, x: 8, y: 8 },
      { good: 'herb', box: 20, x: 17, y: 7 },
      { good: 'flour', box: 17, x: 14, y: 16 },
    ],
  },
  raw: {
    width: GOODS_W,
    layers: [
      { good: 'wood', box: 23, x: 11, y: 10 },
      { good: 'stone', box: 17, x: 18, y: 7 },
      { good: 'gold', box: 16, x: 7, y: 17 },
    ],
  },
  hides: {
    width: GOODS_W,
    layers: [
      { good: 'leather', box: 21, x: 8, y: 10 },
      { good: 'wool', box: 18, x: 16, y: 15 },
    ],
  },
  building: {
    width: GOODS_W,
    layers: [
      { good: 'pillar', box: 18, x: 7, y: 7 },
      { good: 'brick', box: 18, x: 17, y: 11 },
      { good: 'tile', box: 16, x: 8, y: 19 },
    ],
  },
  weapons: {
    width: GOODS_W,
    layers: [
      { good: 'sword_long', box: 24, x: 7, y: 11 },
      { good: 'bow_long', box: 24, x: 16, y: 11 },
    ],
  },
  armour: {
    width: GOODS_W,
    layers: [
      { good: 'armor_leather', box: 17, x: 17, y: 6 },
      { good: 'armor_chain', box: 20, x: 10, y: 15 },
    ],
  },
  equipment: {
    width: GOODS_W,
    layers: [
      { good: 'tool_iron', box: 21, x: 10, y: 8 },
      { good: 'shoes', box: 18, x: 17, y: 16 },
    ],
  },
  coin: { width: ONE_GOOD_W, layers: [{ good: 'coin', box: 22, x: 10.5, y: 12 }] },
  holy_oil: { width: ONE_GOOD_W, layers: [{ good: 'holy_oil', box: 22, x: 10.5, y: 12 }] },
  other: {
    width: GOODS_W,
    layers: [
      { good: 'potion_heal_big', box: 20, x: 7, y: 11 },
      { good: 'amulet_strength', box: 20, x: 16, y: 13 },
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
