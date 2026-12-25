import { SNAP_DISTANCE } from './motion.js';

/**
 * Eases a ship onto a new track. The curve a ship draws on is read over the legs ahead of it, so an order
 * that changes them moves the curve under the hull at once, by up to a node. The ship keeps the place and
 * pace it had, and the gap to the new curve closes over the next second. Artistic approximation, on
 * render time.
 */
export interface ShipGlide {
  tick: number;
  /** Where the track led at `tick`, and its pace a tick, world px. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The track is new at `tick`, so its pace is not known yet. */
  unpaced: boolean;
  /** How far off the track the ship draws. */
  offX: number;
  offY: number;
}

/** A track that leads this far from where its last pace would have, world px, is a new one. A ship under
 *  way changes its pace by a small part of a pixel a tick. */
const JUMP_PX = 1.5;
/** No ship sails this far in a tick, world px, so a track that has just moved and does it again moved twice. */
const MAX_PACE_PX = 12;
/** The ticks the gap to the new track takes to close by about two thirds. */
const CLOSE_TICKS = 9;
/** A gap under this is closed, world px. */
const CLOSED_PX = 0.05;

export function startGlide(tick: number, x: number, y: number): ShipGlide {
  return { tick, x, y, vx: 0, vy: 0, unpaced: true, offX: 0, offY: 0 };
}

/** Advance `glide` to `tick`, where the ship's track leads to `x`, `y`. */
export function glideTo(glide: ShipGlide, tick: number, x: number, y: number): void {
  const elapsed = tick - glide.tick;
  if (elapsed === 0) return;
  const jumpX = x - (glide.x + glide.vx * elapsed);
  const jumpY = y - (glide.y + glide.vy * elapsed);
  const jump = Math.hypot(jumpX, jumpY);
  if (elapsed < 0 || jump > SNAP_DISTANCE) {
    Object.assign(glide, startGlide(tick, x, y));
    return;
  }
  const close = Math.exp(-elapsed / CLOSE_TICKS);
  glide.offX *= close;
  glide.offY *= close;
  const sailed = Math.hypot(x - glide.x, y - glide.y) <= MAX_PACE_PX * elapsed;
  glide.unpaced = jump > JUMP_PX * elapsed && !(glide.unpaced && sailed);
  if (glide.unpaced) {
    glide.offX -= jumpX;
    glide.offY -= jumpY;
  } else {
    glide.vx = (x - glide.x) / elapsed;
    glide.vy = (y - glide.y) / elapsed;
    if (Math.hypot(glide.offX, glide.offY) < CLOSED_PX) {
      glide.offX = 0;
      glide.offY = 0;
    }
  }
  glide.tick = tick;
  glide.x = x;
  glide.y = y;
}
