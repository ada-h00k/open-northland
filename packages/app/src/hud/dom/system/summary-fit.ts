/**
 * Which of the bar's stock layouts fits its room. Widths are reckoned from the figures instead of measured:
 * a joined counter is not on the page to measure, and a measure would lay the whole HUD out. The px mirror
 * `.on-bar__count` in `foundation.css`.
 */

/** Design px of the short good's own icon behind a figure. */
export const SHORT_ICON_PX = 17;
const COUNT_PAD_PX = 10;
const COUNT_GAP_PX = 4;
const PERSON_ICON_PX = 21;
/** The free men's counter, a smaller figure and "9+" at the most. */
export const FREE_MEN_COUNTER_PX = 44;
/** The widest digit of the figures' tabular type. */
const DIGIT_PX = 7.5;
/** Digits a stock figure is given at the least, so passing 10 or 100 units never folds the bar. */
const LEAST_DIGITS = 3;
/** Room past its width a wider layout waits for before it comes back, so a figure's digit coming and going
 *  does not fold and unfold the bar. */
const UNFOLD_SLACK_PX = 24;

const digitsOf = (amount: number): number => String(amount).length;

export function stockCounterWidth(pictureWidth: number, amount: number, short: boolean): number {
  const figure = Math.max(LEAST_DIGITS, digitsOf(amount)) * DIGIT_PX;
  return COUNT_PAD_PX + pictureWidth + COUNT_GAP_PX + figure + (short ? COUNT_GAP_PX + SHORT_ICON_PX : 0);
}

export function personCounterWidth(count: number): number {
  return COUNT_PAD_PX + PERSON_ICON_PX + COUNT_GAP_PX + Math.max(LEAST_DIGITS, digitsOf(count)) * DIGIT_PX;
}

/** The index of the widest layout of `widths`, listed from the widest, that `room` holds: the narrowest when
 *  none does, and `current` while a wider one fits only just. */
export function fittingLayout(widths: readonly number[], room: number, current: number): number {
  const first = (slack: number): number => {
    const fits = widths.findIndex((width) => width + slack <= room);
    return fits === -1 ? widths.length - 1 : fits;
  };
  return Math.max(first(0), Math.min(current, first(UNFOLD_SLACK_PX)));
}
