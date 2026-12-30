import type { TextureSource } from 'pixi.js';
import type { AtlasFrame, BuildTimeSheet } from '../../../data/sprites/index.js';
import { readFrameRgba } from '../../textures/recoloured-pages.js';

/**
 * The order a wall piece's pixels appear in while its site is built. The pack times no wall art, and a
 * level cut across a piece running up the screen would raise it end by end, so the time is read from the
 * art: how far a pixel stands above the foot of its column. A project choice, not the original's.
 */

const RGBA = 4;
const ALPHA = 3;
/** Alpha from which a pixel counts as the wall's foot rather than its soft edge. */
const OPAQUE_ALPHA = 128;
/** The foot's own time: past 0, so an untouched site shows bare earth. */
const FIRST_TIME = 1;
const LAST_TIME = 255;
/** Further than this between neighbouring columns the foot leaves the ground: a post's cap overhangs, or a
 *  corner's far arm stands behind the near one. Measured on the stone wall kit, whose feet step by 15 px
 *  at most and whose overhangs by 65 px or more. */
const FOOT_STEP_MAX_PX = 20;

const sheets = new WeakMap<AtlasFrame, BuildTimeSheet>();

/** The build times of a wall piece's `frame`, or null while its pixels cannot be read. */
export function wallRiseTimes(source: TextureSource, frame: AtlasFrame): BuildTimeSheet | null {
  let sheet = sheets.get(frame);
  if (sheet === undefined) {
    const pixels = readFrameRgba(source, frame);
    if (pixels === null) return null;
    const { x, y, width, height } = frame;
    sheet = { x, y, width, height, values: riseTimes(pixels, width, height) };
    sheets.set(frame, sheet);
  }
  return sheet;
}

/**
 * Per pixel of a `width`×`height` straight-alpha RGBA frame, its build time by its height above the foot
 * of its column, over the tallest column. So the top edge stays parallel to the ground, and where a
 * corner's far arm stands behind the near one, it follows once the near one is up.
 */
export function riseTimes(pixels: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const opaque = (x: number, y: number): boolean =>
    (pixels[(y * width + x) * RGBA + ALPHA] ?? 0) >= OPAQUE_ALPHA;
  const lowest = new Int32Array(width).fill(-1);
  for (let x = 0; x < width; x++) {
    let bottom = height - 1;
    while (bottom >= 0 && !opaque(x, bottom)) bottom--;
    lowest[x] = bottom;
  }
  const foot = footLine(lowest);
  let tallest = 1;
  for (let x = 0; x < width; x++) {
    if ((lowest[x] ?? -1) < 0) continue;
    let top = 0;
    while (!opaque(x, top)) top++;
    tallest = Math.max(tallest, (foot[x] ?? 0) - top);
  }
  const times = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const above = Math.max(0, (foot[x] ?? -1) - y);
      const time = FIRST_TIME + Math.round((above / tallest) * (LAST_TIME - FIRST_TIME));
      times[y * width + x] = Math.min(LAST_TIME, time);
    }
  }
  return times;
}

/**
 * The foot of each column from its lowest opaque row (-1 for a clear column), followed outwards from the
 * lowest of all: over a step past {@link FOOT_STEP_MAX_PX} the line runs on level, so what hangs above it
 * counts as high up the wall instead of standing on the ground.
 */
function footLine(lowest: Int32Array): Int32Array {
  const foot = Int32Array.from(lowest);
  let front = 0;
  for (let x = 1; x < lowest.length; x++) if ((lowest[x] ?? -1) > (lowest[front] ?? -1)) front = x;
  for (const side of [-1, 1]) {
    let nearLowest = lowest[front] ?? -1;
    let nearFoot = nearLowest;
    for (let x = front + side; x >= 0 && x < lowest.length; x += side) {
      const own = lowest[x] ?? -1;
      if (own < 0) continue;
      const step = own - nearLowest;
      nearFoot += Math.abs(step) > FOOT_STEP_MAX_PX ? 0 : step;
      nearLowest = own;
      foot[x] = nearFoot;
    }
  }
  return foot;
}
