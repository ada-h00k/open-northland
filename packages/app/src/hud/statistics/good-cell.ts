import { element } from '@open-northland/ui/parts/dom';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import type { StatisticsNaming } from './tab.js';

/** Design px of a row's good icon. */
export const ROW_ICON_PX = 20;

export function goodName(naming: StatisticsNaming, goodType: number): string {
  return naming.goodLabel(goodType) ?? naming.goodIdOf(goodType) ?? `#${goodType}`;
}

/** Fill `holder` with a good's icon; a good without a content id keeps the empty box. */
export function paintGoodInto(
  holder: HTMLElement,
  goodId: string | undefined,
  px: number,
  paint: GoodIconPainter | undefined,
): void {
  holder.innerHTML = goodIconMarkup(px);
  const frame = holder.querySelector('.on-good__frame');
  if (goodId !== undefined && frame instanceof HTMLElement) paint?.(frame, goodId, px);
}

/** A good's icon as an element of its own, for a cell that holds several. */
export function goodIcon(
  goodId: string | undefined,
  px: number,
  paint: GoodIconPainter | undefined,
): HTMLElement {
  const icon = element('span', 'on-stats-icon');
  paintGoodInto(icon, goodId, px, paint);
  return icon;
}
