import type { StatisticsNaming } from './tab.js';

/** Design px of a row's good icon. */
export const ROW_ICON_PX = 20;

export function goodName(naming: StatisticsNaming, goodType: number): string {
  return naming.goodLabel(goodType) ?? naming.goodIdOf(goodType) ?? `#${goodType}`;
}
