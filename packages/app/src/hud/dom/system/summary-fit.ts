/**
 * Which of the bar's stock layouts fits its room. Widths are reckoned from the figures instead of measured:
 * a joined counter is not on the page to measure, and a measure would lay the whole HUD out. The px mirror
 * `.on-bar__count` in `foundation.css`.
 */

const COUNT_PAD_PX = 10;
const COUNT_GAP_PX = 4;
const PERSON_ICON_PX = 21;
/** A digit of the figures' tabular type, rounded up. */
const DIGIT_PX = 6.2;
/** Digits reckoned for a figure at the least. The page gives it two; the third is held in reserve, so
 *  passing 100 units never folds the bar. */
const LEAST_DIGITS = 3;
/** Room past its width a wider layout waits for before it comes back, so a figure's digit coming and going
 *  does not fold and unfold the bar. */
const UNFOLD_SLACK_PX = 24;

const digitsOf = (amount: number): number => String(amount).length;

export function stockCounterWidth(pictureWidth: number, amount: number): number {
  return COUNT_PAD_PX + pictureWidth + COUNT_GAP_PX + Math.max(LEAST_DIGITS, digitsOf(amount)) * DIGIT_PX;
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
