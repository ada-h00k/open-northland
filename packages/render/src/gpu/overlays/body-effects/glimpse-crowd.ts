import { TILE_HALF_W } from '../../../data/projection/index.js';

/** World px of the squares hidden men are counted in: those of a man's own and of the eight round it are his
 *  crowd. */
const SQUARE_PX = 3 * TILE_HALF_W;
/** The least share of his light a man keeps in the thickest crowd. */
const LEAST_SHARE = 0.7;
/** How fast a growing crowd dims each of its men. */
const CROWD_ROOT = 1 / 4;
/** Past any row of squares a map has, so a square's two numbers make one key. */
const ROW_SPAN = 2 ** 20;

const squareOf = (x: number, y: number): number =>
  Math.floor(x / SQUARE_PX) + Math.floor(y / SQUARE_PX) * ROW_SPAN;

/**
 * The share of his bent light each of `men` keeps, by his place in the list. The eye adds up what wavers near
 * each other, so a crowd of `n` leaves each of them one part in the fourth root of `n`. Tuned by eye.
 */
export function crowdShares(men: readonly { readonly x: number; readonly y: number }[]): number[] {
  const squares = new Map<number, number>();
  for (const { x, y } of men) {
    const square = squareOf(x, y);
    squares.set(square, (squares.get(square) ?? 0) + 1);
  }
  return men.map(({ x, y }) => {
    let crowd = 0;
    for (const dx of [-SQUARE_PX, 0, SQUARE_PX])
      for (const dy of [-SQUARE_PX, 0, SQUARE_PX]) crowd += squares.get(squareOf(x + dx, y + dy)) ?? 0;
    return Math.max(LEAST_SHARE, 1 / crowd ** CROWD_ROOT);
  });
}
