import type { AtlasFrame } from '../../../data/sprites/atlas.js';
import type { AlphaMask } from './alpha-mask.js';
import { maskSolidAt } from './alpha-mask.js';

/** Columns sampled across a frame for its keel line. */
const KEEL_COLUMNS = 24;

/** The least height of a hull's side in a column, frame px. What hangs lower and is shorter is an oar, a
 *  steering paddle or a bowsprit. Observation of the ship frames: a side-on oar blade stands up to 18 px. */
const MIN_SIDE_PX = 20;

/** Per frame, so a hull's scan runs once per bob rather than per drawn frame. */
const keelCache = new WeakMap<AtlasFrame, Int16Array>();

/**
 * The bottom edge of the hull's side in each of {@link KEEL_COLUMNS} columns across `frame`, as
 * frame-local `(x, y)` pairs: the lowest unbroken run of solid texels at least {@link MIN_SIDE_PX} tall.
 * Columns without one are skipped. For a hull drawn above the water, that edge is where it meets the water.
 */
export function keelLine(mask: AlphaMask, frame: AtlasFrame): Int16Array {
  const cached = keelCache.get(frame);
  if (cached !== undefined) return cached;
  const points: number[] = [];
  const columns = Math.min(KEEL_COLUMNS, frame.width);
  for (let c = 0; c < columns; c++) {
    const lx = Math.floor(((c + 0.5) * frame.width) / columns);
    let run = 0;
    for (let ly = frame.height - 1; ly >= 0 && run < MIN_SIDE_PX; ly--) {
      run = maskSolidAt(mask, frame.x + lx, frame.y + ly) ? run + 1 : 0;
      if (run === MIN_SIDE_PX) points.push(lx, ly + MIN_SIDE_PX);
    }
  }
  const keel = Int16Array.from(points);
  keelCache.set(frame, keel);
  return keel;
}
