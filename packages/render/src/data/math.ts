/** Clamp `v` into the inclusive `[lo, hi]` range (callers pass `lo ≤ hi`). */
export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

export function clamp01(v: number): number {
  return Math.min(Math.max(v, 0), 1);
}

/** Linear interpolate from `a` to `b` by `t`, unclamped - a bounded blend clamps `t` itself. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Hermite ease of `v` from 0 at `lo` to 1 at `hi`, clamped outside that range. */
export function smoothstep(lo: number, hi: number, v: number): number {
  const t = clamp01((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
}

/** Fast at first, settling into 1. `t` runs 0 to 1. */
export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Slow at first, like a fall. `t` runs 0 to 1. */
export function easeInQuad(t: number): number {
  return t * t;
}

/** The fractional part of `t`, for a loop that runs 0 to 1 over and over. */
export function cycle(t: number): number {
  return t - Math.floor(t);
}

/** Rec. 601 luma weights. */
export const LUMA_WEIGHTS = [0.299, 0.587, 0.114] as const;

/** The Rec. 601 luma of a colour, on its channels' own scale. */
export function luma(r: number, g: number, b: number): number {
  return r * LUMA_WEIGHTS[0] + g * LUMA_WEIGHTS[1] + b * LUMA_WEIGHTS[2];
}
