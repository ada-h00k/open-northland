import { clamp01, easeOutCubic, smoothstep } from '../math.js';

/**
 * The blur of a body an arrow just missed by its blur potion: faint copies of it slide out to both sides,
 * shimmer there a moment and gather back in. Open Northland's presentation, timed in sim ticks so it holds
 * still in a pause; extents in world px at zoom 1, tuned by eye.
 */

/** The copies' way out (about 0.15 s), their stay (about 0.3 s) and their way back in (about 0.5 s). */
const SPREAD_TICKS = 2;
const STAY_TICKS = 4;
const GATHER_TICKS = 6;
export const DODGE_BLUR_TICKS = SPREAD_TICKS + STAY_TICKS + GATHER_TICKS;

/** One copy of the body. */
interface BlurCopy {
  /** World px to the side at full spread; negative is screen-left. */
  readonly reach: number;
  readonly alpha: number;
  /** Over the body, where it softens the body's own edges, or behind it. */
  readonly over: boolean;
}

/** The copies from back to front. */
export const BLUR_COPIES: readonly BlurCopy[] = [
  { reach: -13, alpha: 0.2, over: false },
  { reach: 13, alpha: 0.2, over: false },
  { reach: -7, alpha: 0.34, over: false },
  { reach: 7, alpha: 0.34, over: false },
  { reach: 2, alpha: 0.18, over: true },
];

/** How far each copy sways about its place, and the ticks of one sway. */
const SWAY_PX = 1.5;
const SWAY_TICKS = 5;

/** How far the blur is open, 0..1, `age` ticks after the dodge; 0 outside its life. */
export function dodgeBlurOpen(age: number): number {
  if (age <= 0 || age >= DODGE_BLUR_TICKS) return 0;
  const left = DODGE_BLUR_TICKS - age;
  return Math.min(clamp01(age / SPREAD_TICKS), clamp01(left / GATHER_TICKS));
}

/** The tick a dodge at `tick` starts its blur from, so one that is still `open` goes on from there instead
 *  of closing at once. */
export function dodgeBlurStart(tick: number, open: number): number {
  return tick - open * SPREAD_TICKS;
}

/** Where a copy stands beside the body and how strongly it shows, written in place. */
export interface BlurCopyPose {
  dx: number;
  alpha: number;
}

/** Copy `index` of a blur `open` this far at `time` ticks, written to `out`. */
export function blurCopyPose(index: number, open: number, time: number, out: BlurCopyPose): void {
  const copy = BLUR_COPIES[index];
  if (copy === undefined) return;
  const sway = Math.sin((2 * Math.PI * time) / SWAY_TICKS + index) * SWAY_PX;
  out.dx = (copy.reach + sway) * easeOutCubic(open);
  out.alpha = copy.alpha * smoothstep(0, 1, open);
}
