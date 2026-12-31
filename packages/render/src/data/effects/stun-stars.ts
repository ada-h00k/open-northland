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
 *  one on the rest. A star never grows or turns on its way, as the original animates by whole sprites. */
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

/** The side of a painted star's frame, px: odd, so the star's middle and its tip take a whole pixel. */
export const STUN_STAR_FRAME_PX = 13;
/** Painted px per art px: the art's own size hides too much of the face, its next smaller one is half as
 *  large. */
const STAR_SCALE = 0.88;
/** What shrinking takes from the dark rim and the glint, given back: the gain on the coverage, and the one
 *  on a shade's distance from the middle grey. */
const COVERAGE_GAIN = 1.6;
const CONTRAST = 1.3;
const MIDDLE_GREY = 128;

/** The art of one star size as straight RGBA, and the star's middle in it, art px. */
export interface SilverStar {
  readonly pixels: Uint8ClampedArray;
  readonly width: number;
  readonly middleX: number;
  readonly middleY: number;
}

/**
 * Paint `silver` gilded and shrunk into frame `index` of the premultiplied `out`, a strip of `frames`
 * frames of {@link STUN_STAR_FRAME_PX}. A painted pixel averages the art it covers.
 */
export function paintStunStar(silver: SilverStar, out: Uint8Array, frames: number, index: number): void {
  const reach = 1 / STAR_SCALE;
  const half = STUN_STAR_FRAME_PX / 2;
  const height = silver.pixels.length / RGBA / silver.width;
  for (let y = 0; y < STUN_STAR_FRAME_PX; y++) {
    const top = silver.middleY + (y - half) * reach;
    for (let x = 0; x < STUN_STAR_FRAME_PX; x++) {
      const left = silver.middleX + (x - half) * reach;
      const at = ((y * frames + index) * STUN_STAR_FRAME_PX + x) * RGBA;
      let coverage = 0;
      let shade = 0;
      for (let sy = Math.max(0, Math.floor(top)); sy < Math.min(height, top + reach); sy++) {
        for (let sx = Math.max(0, Math.floor(left)); sx < Math.min(silver.width, left + reach); sx++) {
          const from = (sy * silver.width + sx) * RGBA;
          const share = (overlap(sx, left, reach) * overlap(sy, top, reach)) / (reach * reach);
          const covered = (silver.pixels[from + 3] ?? 0) * share;
          coverage += covered;
          // The star is grey, so one channel is its brightness.
          shade += (silver.pixels[from + 1] ?? 0) * covered;
        }
      }
      if (coverage === 0) continue;
      const bright = MIDDLE_GREY + (shade / coverage - MIDDLE_GREY) * CONTRAST;
      const alpha = Math.min(BYTE_MAX, Math.round(coverage * COVERAGE_GAIN));
      for (let c = 0; c < 3; c++) out[at + c] = Math.round((goldChannel(bright, c) * alpha) / BYTE_MAX);
      out[at + 3] = alpha;
    }
  }
}

/** How much of the art pixel at `px` lies in the span of `reach` from `start`. */
function overlap(px: number, start: number, reach: number): number {
  return Math.min(px + 1, start + reach) - Math.max(px, start);
}

function goldChannel(bright: number, channel: number): number {
  let below: (typeof GOLD_RAMP)[number] = GOLD_RAMP[0];
  if (bright <= below.at) return below.colour[channel] ?? 0;
  for (const stop of GOLD_RAMP) {
    const value = stop.colour[channel] ?? 0;
    if (bright <= stop.at) {
      return lerp(below.colour[channel] ?? 0, value, (bright - below.at) / (stop.at - below.at));
    }
    below = stop;
  }
  return below.colour[channel] ?? 0;
}
