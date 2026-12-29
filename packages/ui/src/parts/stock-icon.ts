import { escapeHtml } from './dom.js';

/** The pictures of the summary bar's stock groups, one row of `assets/stock/icons.webp`, in its order. */
const STOCK_ICONS = [
  'food',
  'mead',
  'beer',
  'spice',
  'crops',
  'raw',
  'hides',
  'building',
  'weapons',
  'armour',
  'equipment',
  'other',
] as const;
export type StockIcon = (typeof STOCK_ICONS)[number];

const FULL_PCT = 100;

/** The picture of a stock group, in a box `className` sizes. */
export function stockIconMarkup(icon: StockIcon, className: string): string {
  const x = (STOCK_ICONS.indexOf(icon) / (STOCK_ICONS.length - 1)) * FULL_PCT;
  return `<span class="${escapeHtml(className)} on-stock-icon" aria-hidden="true" style="background-position:${x}% 0"></span>`;
}
