import { components } from '@open-northland/sim';
import { clamp01 } from '../math.js';

// The look of fire on a living body (`Ablaze`). Our own presentation, every number tuned by eye.

const { WOUND_STRENGTH_STEPS } = components;

/** How a body burns between frames: what the sim says of it, eased, so a fire flares up and dies down. */
export interface BodyBlaze {
  /** 0..1, towards the fire's strength. */
  level: number;
  /** The hitpoints still to burn off as last seen: more of them is another fiery blow. */
  pending: number;
  /** Render times of the last frame and of the last fiery blow. */
  at: number;
  flaredAt: number;
}

/** Ticks a fire takes to rise to its full strength or die down from it. */
const EASE_TICKS = 8;
const FLARE_TICKS = 7;
const FLARE_GROWTH = 0.45;
/** What the weakest fire shows of the strongest. */
const LEVEL_MIN = 0.3;

/** The fire that has just caught on a body, out of the blow that lit it. */
export function caughtBlaze(pending: number, renderTime: number): BodyBlaze {
  return { level: 0, pending, at: renderTime, flaredAt: renderTime };
}

/** Bring `blaze` to `renderTime`; `strength` and `pending` are the sim's, both 0 once the fire is out. */
export function easeBlaze(blaze: BodyBlaze, strength: number, pending: number, renderTime: number): void {
  const target =
    strength <= 0 ? 0 : LEVEL_MIN + (1 - LEVEL_MIN) * clamp01((strength - 1) / (WOUND_STRENGTH_STEPS - 1));
  const step = Math.max(0, renderTime - blaze.at) / EASE_TICKS;
  blaze.level += Math.max(-step, Math.min(step, target - blaze.level));
  // A clock set back leaves the last blow ahead of it.
  blaze.flaredAt = pending > blaze.pending ? renderTime : Math.min(blaze.flaredAt, renderTime);
  blaze.pending = pending;
  blaze.at = renderTime;
}

/** How much larger a fire stands just after a fiery blow, 1 at rest. */
export function blazeFlare({ at, flaredAt }: BodyBlaze): number {
  return 1 + FLARE_GROWTH * clamp01(1 - (at - flaredAt) / FLARE_TICKS);
}

/** Where a flame sits on a body: `side` of its half width and `up` of its height, its size against the one
 *  at the feet, and whether the body stands before it. */
interface FlameSeat {
  readonly side: number;
  readonly up: number;
  readonly size: number;
  readonly behind: boolean;
}

/** The flames of a body in the order they catch: a faint fire shows the first ones only. */
const FLAME_SEATS: readonly FlameSeat[] = [
  { side: -0.3, up: 0.1, size: 0.72, behind: false },
  { side: 0.1, up: 0.28, size: 1.2, behind: true },
  { side: 0.65, up: 0.2, size: 0.68, behind: false },
  { side: -0.62, up: 0.3, size: 1, behind: true },
  { side: 0.7, up: 0.36, size: 0.95, behind: true },
  { side: -0.05, up: 0.42, size: 0.5, behind: false },
];
export const BODY_FLAMES = FLAME_SEATS.length;
/** Flames a body keeps in a crowd of burning ones. */
export const CROWD_BODY_FLAMES = 2;

/** A man's drawn height, which the flame sizes are tuned on, and the sizes a beast's stays within. */
const MAN_HEIGHT_PX = 38;
const SIZE_MIN = 0.7;
const SIZE_MAX = 2.4;
/** A body's half width against its height, so a raised weapon does not spread the fire. */
const HALF_WIDTH_SHARE = 0.27;
const FLAME_SCALE = 0.85;
/** A flame's size at the faintest fire against its full one. */
const LOW_SIZE = 0.55;

export interface BodyFlamePose {
  x: number;
  y: number;
  scale: number;
  alpha: number;
  behind: boolean;
}

/** Flame `i` of a body `height` px tall: its foot's offset from the body's feet (y down), size and place. */
export function bodyFlame(blaze: BodyBlaze, height: number, i: number, out: BodyFlamePose): void {
  const seat = FLAME_SEATS[i];
  if (seat === undefined) {
    out.alpha = 0;
    return;
  }
  const size = Math.max(SIZE_MIN, Math.min(SIZE_MAX, height / MAN_HEIGHT_PX));
  out.x = seat.side * height * HALF_WIDTH_SHARE;
  out.y = -seat.up * height;
  out.scale = FLAME_SCALE * size * seat.size * (LOW_SIZE + (1 - LOW_SIZE) * blaze.level) * blazeFlare(blaze);
  out.alpha = clamp01(blaze.level * (BODY_FLAMES + 1) - i);
  out.behind = seat.behind;
}
