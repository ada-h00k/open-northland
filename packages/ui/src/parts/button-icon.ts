import { escapeHtml } from './dom.js';

/** The sheet's grid: the pictures of a map's buttons in the order of the names a map stores
 *  (`BUTTON_ICONS` of `@open-northland/data`), row by row. `foundation.css` sizes it by the same grid. */
const SHEET_COLUMNS = 12;
const SHEET_ROWS = 12;
const FULL_PCT = 100;
/** Sheet px a side of one icon's cell. */
const CELL_PX = 96;

/** The sheet and the cell of one icon in it, for a surface that crops it itself; null for a place the
 *  sheet lacks. */
export function buttonIconCell(index: number) {
  if (!inSheet(index)) return null;
  return {
    url: new URL('../assets/map-buttons/icons.webp', import.meta.url).href,
    sheet: { width: SHEET_COLUMNS * CELL_PX, height: SHEET_ROWS * CELL_PX },
    rect: {
      x: (index % SHEET_COLUMNS) * CELL_PX,
      y: Math.floor(index / SHEET_COLUMNS) * CELL_PX,
      width: CELL_PX,
      height: CELL_PX,
    },
  };
}

/** The pictures of a seat's own rites and of the grace that pays for them, one row of their own sheet: a
 *  map's button cannot carry them, so the names a map stores do not list them. */
const RITE_ICONS = ['grace', 'divineCare', 'goldenAge'] as const;
export type RiteIcon = (typeof RITE_ICONS)[number];

export function isRiteIcon(icon: string): icon is RiteIcon {
  return RITE_ICONS.some((each) => each === icon);
}

/** The picture of a rite or of grace, in a box `className` sizes. */
export function riteIconMarkup(icon: RiteIcon, className: string): string {
  const x = (RITE_ICONS.indexOf(icon) / (RITE_ICONS.length - 1)) * FULL_PCT;
  return `<span class="${escapeHtml(className)} on-rite-icon" style="background-position:${x}% 0"></span>`;
}

const inSheet = (index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < SHEET_COLUMNS * SHEET_ROWS;

/**
 * The picture of a map button's icon, by its place among the names a map stores: a box `className`
 * sizes, showing its cell of the sheet. A place the sheet lacks shows an empty box.
 */
export function buttonIconMarkup(index: number, className: string): string {
  if (!inSheet(index)) return `<span class="${escapeHtml(className)}"></span>`;
  const x = ((index % SHEET_COLUMNS) / (SHEET_COLUMNS - 1)) * FULL_PCT;
  const y = (Math.floor(index / SHEET_COLUMNS) / (SHEET_ROWS - 1)) * FULL_PCT;
  return `<span class="${escapeHtml(className)} on-button-icon" style="background-position:${x}% ${y}%"></span>`;
}
