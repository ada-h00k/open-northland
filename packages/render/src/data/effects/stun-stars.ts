import { lerp } from '../math.js';
import { frac } from './random.js';

/**
 * The stars that circle a stunned body's head, an Open Northland addition: the original has no stun.
 * They are the original's experience star gilded, so a dizzy soldier is not read as a seasoned one, and
 * ride a flat ring over the head, passing in front of it and then behind. Extents in world px at zoom 1
 * and times in sim ticks, tuned by eye.
 */

export const STUN_STARS = 3;
/** Sim ticks one turn round the head takes. */
const TURN_TICKS = 22;
const RING_RADIUS_X = 10;
/** The ring is seen from above at the map's angle, so the projection squashes it. */
const RING_RADIUS_Y = 3.5;
/** How far over the top of the body the ring's middle floats: below it, so the ring girds the head
 *  and a star on the far side passes behind it. */
export const STUN_RING_LIFT = -4;
const TURN = Math.PI * 2;

/** The art's sizes a star shows, as experience tiers: the small one on the far side of the ring, the next
 *  one on the rest. A star is never scaled or turned, as the original draws a sprite at its own pixels. */
export const STUN_STAR_TIERS = [1, 2] as const;
export type StunStarTier = (typeof STUN_STAR_TIERS)[number];
/** How near the camera, from -1 at the back of the ring to 1, a star takes the larger size. */
const LARGE_FROM = -0.5;

/** One star of the ring, written in place. */
export interface StunStar {
  /** Offsets from the ring's middle, world px. */
  x: number;
  y: number;
  tier: StunStarTier;
  /** Whether the star is on the camera's side of the head, so it paints over the body. */
  front: boolean;
}

/** Star `star` of a stunned body's ring at `renderTime` ticks, written to `out`. `seed` sets where on
 *  the ring the stars start, so a stunned rank does not turn in step. */
export function stunStar(renderTime: number, seed: number, star: number, out: StunStar): void {
  const angle = (renderTime / TURN_TICKS + frac(seed, 0) + star / STUN_STARS) * TURN;
  const near = Math.sin(angle);
  out.x = Math.cos(angle) * RING_RADIUS_X;
  out.y = near * RING_RADIUS_Y;
  out.tier = near >= LARGE_FROM ? 2 : 1;
  out.front = near >= 0;
}

/** The gold each brightness of the silver star turns into, darkest first: a brown rim, amber shade and a
 *  pale glint. */
const GOLD_RAMP = [
  { at: 0, colour: [16, 8, 0] },
  { at: 50, colour: [72, 36, 4] },
  { at: 110, colour: [196, 128, 20] },
  { at: 170, colour: [250, 206, 60] },
  { at: 235, colour: [255, 252, 200] },
] as const;
const RGBA = 4;
const BYTE_MAX = 255;

/** Gild the straight RGBA `silver`, `width` px a row, into the premultiplied `out`, whose rows are
 *  `outWidth` px, from its column `left`. */
export function gildStar(
  silver: Uint8ClampedArray,
  width: number,
  out: Uint8Array,
  outWidth: number,
  left: number,
): void {
  for (let from = 0; from < silver.length; from += RGBA) {
    const px = from / RGBA;
    const to = (Math.floor(px / width) * outWidth + left + (px % width)) * RGBA;
    const alpha = silver[from + 3] ?? 0;
    // The star is grey, so one channel is its brightness.
    const bright = silver[from + 1] ?? 0;
    for (let c = 0; c < 3; c++) out[to + c] = Math.round((goldChannel(bright, c) * alpha) / BYTE_MAX);
    out[to + 3] = alpha;
  }
}

function goldChannel(bright: number, channel: number): number {
  let below: (typeof GOLD_RAMP)[number] = GOLD_RAMP[0];
  for (const stop of GOLD_RAMP) {
    const value = stop.colour[channel] ?? 0;
    if (bright <= stop.at) {
      const span = stop.at - below.at;
      return span === 0 ? value : lerp(below.colour[channel] ?? 0, value, (bright - below.at) / span);
    }
    below = stop;
  }
  return below.colour[channel] ?? 0;
}
