import { clamp, clamp01 } from '../math.js';
import { frac } from './random.js';

/** Where a structure burns: a place on its picture, px of the frame, and what burns there. */
export interface FireSeat {
  readonly x: number;
  readonly y: number;
  /** How the roof runs there, px down per px to the right. */
  readonly slope: number;
  /** Along the top edge, where the flames rise from behind the roof, or out on its face. */
  readonly on: 'ridge' | 'face';
  /** The fire's size there, 0.7..1.25. */
  readonly size: number;
}

/** What a picture shows of its material: opaque enough to stand for a wall or a roof. */
const SOLID_ALPHA = 200;
const RGBA = 4;
/** Solid rows a column's top takes, so a stray pixel or a rope is no roof. */
const TOP_RUN = 4;
/** World px: chimneys, masts and poles up to this wide are no roof line; seats stand this far apart along
 *  it, and this far in from its ends. */
const SPIKE_PX = 26;
const RIDGE_STEP_PX = 23;
const MARGIN_PX = 9;
/** The roof's share of a picture's height under its top edge, and the rows of seats on it. */
const ROOF_SHARE = 0.46;
const FACE_ROWS = [0.3, 0.72] as const;
const FACE_STEP_PX = 30;
/** How far seats stray from their even places, as a share of the step. */
const JITTER = 0.3;
const SLOPE_SPAN_PX = 9;
const MOST_SLOPE = 1;
const MOST_SEATS = 18;
const LEAST_WIDTH_PX = 8;

/**
 * Read the seats of a fire off a picture of `width` x `height` px drawn at `scale`: along its top edge with
 * the chimneys taken off, and in rows down the face of the roof. Approximation: it reads alpha alone, so it
 * guesses where the roof ends. Empty for a picture with no solid column.
 */
export function roofSeats(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  scale: number,
  seed: number,
): readonly FireSeat[] {
  const px = 1 / Math.max(scale, 1e-3);
  const { top, bottom, left, right } = outlineOf(rgba, width, height);
  if (right - left < LEAST_WIDTH_PX) return [];
  const line = withoutSpikes(top, left, right, Math.round((SPIKE_PX * px) / 2));
  const lineAt = (x: number): number => line[clamp(Math.round(x), left, right)] ?? height;
  const floorAt = (x: number): number => bottom[clamp(Math.round(x), left, right)] ?? height;
  const slopeAt = (x: number): number => {
    const span = SLOPE_SPAN_PX * px;
    return clamp((lineAt(x + span) - lineAt(x - span)) / (2 * span), -MOST_SLOPE, MOST_SLOPE);
  };
  const seats: FireSeat[] = [];
  const seat = (x: number, y: number, slope: number, on: FireSeat['on'], n: number): void => {
    seats.push({ x, y, slope, on, size: 0.7 + 0.55 * frac(seed, n + 300) });
  };
  const from = left + Math.min(MARGIN_PX * px, (right - left) / 4);
  const to = right - Math.min(MARGIN_PX * px, (right - left) / 4);
  const along = (stepPx: number, shift: number, n: number, place: (x: number, n: number) => void): number => {
    const count = Math.max(1, Math.round((to - from) / (stepPx * px)));
    for (let i = 0; i < count; i++) {
      const even = (i + 0.5 + shift + (frac(seed, n + i) - 0.5) * 2 * JITTER) / count;
      place(from + clamp01(even) * (to - from), n + i);
    }
    return n + count;
  };
  let n = along(RIDGE_STEP_PX, 0, 0, (x, k) => seat(x, lineAt(x), slopeAt(x), 'ridge', k));
  FACE_ROWS.forEach((down, row) => {
    n = along(FACE_STEP_PX, row % 2 === 0 ? 0.25 : -0.2, n, (x, k) => {
      const y = lineAt(x) + (floorAt(x) - lineAt(x)) * ROOF_SHARE * (down + (frac(seed, k + 90) - 0.5) * 0.2);
      seat(x, y, slopeAt(x) * (1 - down / 2), 'face', k);
    });
  });
  return seats.length <= MOST_SEATS ? seats : thinned(seats);
}

/** Every `n`th seat left out until they are few enough, so those left still cover the whole roof. */
function thinned(seats: readonly FireSeat[]): readonly FireSeat[] {
  const keep = MOST_SEATS / seats.length;
  return seats.filter((_, i) => Math.floor((i + 1) * keep) > Math.floor(i * keep));
}

interface Outline {
  /** The first and last solid row of each column, past the picture where it has none. */
  readonly top: Int32Array;
  readonly bottom: Int32Array;
  readonly left: number;
  readonly right: number;
}

function outlineOf(rgba: ArrayLike<number>, width: number, height: number): Outline {
  const top = new Int32Array(width).fill(height);
  const bottom = new Int32Array(width).fill(height);
  let left = width;
  let right = -1;
  for (let x = 0; x < width; x++) {
    let run = 0;
    let last = -1;
    for (let y = 0; y < height; y++) {
      if ((rgba[(y * width + x) * RGBA + 3] ?? 0) < SOLID_ALPHA) {
        run = 0;
        continue;
      }
      run++;
      last = y;
      if (run === TOP_RUN && top[x] === height) top[x] = y - TOP_RUN + 1;
    }
    if (top[x] === height) continue;
    bottom[x] = last;
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return { top, bottom, left, right };
}

/** The top edge with every spike up to twice `reach` wide cut down to the roof it stands on. */
function withoutSpikes(top: Int32Array, left: number, right: number, reach: number): Int32Array {
  const pass = (from: Int32Array, pick: (a: number, b: number) => number): Int32Array => {
    const out = from.slice();
    for (let x = left; x <= right; x++) {
      let best = from[x] ?? 0;
      for (let i = Math.max(left, x - reach); i <= Math.min(right, x + reach); i++)
        best = pick(best, from[i] ?? best);
      out[x] = best;
    }
    return out;
  };
  // Rows count down, so the lower edge is the greater row.
  return pass(pass(top, Math.max), Math.min);
}
