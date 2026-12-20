import { clamp01 } from '../math.js';
import { TILE_HALF_H, TILE_HALF_W } from '../projection/index.js';
import { frac } from './random.js';

// The look of burning shots: flames on arrows and stones, the fireball a burning stone bursts into, and
// the fire it leaves on the ground. Our own presentation, every number tuned by eye.

/** Flame frames a sim tick plays: about 19 a second, so fire moves faster than a walk cycle. */
export const FLAME_FRAMES_PER_TICK = 1.6;

/** The frame of an `frames`-long flame loop at `renderTime`, each `seed` starting elsewhere in it. */
export function flameFrame(seed: number, renderTime: number, frames: number): number {
  const at = Math.floor(renderTime * FLAME_FRAMES_PER_TICK + frac(seed, 0) * frames);
  return ((at % frames) + frames) % frames;
}

/** How long the burst of a burning stone's landing shows, in ticks: the flash and fireball in the first
 *  {@link BURST_BALL_TICKS}, the fire it throws out burning down over the rest. */
export const BURST_TICKS = 30;
const BURST_BALL_TICKS = 11;
/** Sparks one burst throws, tongues of fire it flings along the ground, and the spots they set alight. */
export const BURST_SPARKS = 14;
export const BURST_TONGUES = 10;
export const BURST_SPLATTERS = 7;

export interface BurstPose {
  /** Size against a flame tile at scale 1. */
  scale: number;
  alpha: number;
}

const BALL_START_SCALE = 0.8;
const BALL_GROWTH = 1.5;
/** The share of its time a fireball stays whole before it thins out. */
const BALL_SOLID_SHARE = 0.35;

/** The fireball `age` ticks after the landing: it swells fast, then thins out. */
export function burstPose(age: number, out: BurstPose): BurstPose {
  const t = clamp01(age / BURST_BALL_TICKS);
  out.scale = BALL_START_SCALE + BALL_GROWTH * easeOut(t);
  out.alpha = t < BALL_SOLID_SHARE ? 1 : clamp01((1 - t) / (1 - BALL_SOLID_SHARE));
  return out;
}

const FLASH_TICKS = 5;
const FLASH_START_SCALE = 0.6;
const FLASH_GROWTH = 2.6;

/** The pale flash under the fireball: a glow that blows up and is gone within {@link FLASH_TICKS}. */
export function burstFlash(age: number, out: BurstPose): BurstPose {
  const t = clamp01(age / FLASH_TICKS);
  out.scale = FLASH_START_SCALE + FLASH_GROWTH * easeOut(t);
  out.alpha = 1 - t;
  return out;
}

export interface BurstTongue extends BurstPose {
  /** Offset from the landing point, world px, y down. */
  x: number;
  y: number;
  /** Radians the flame leans from upright, toward the way it was thrown. */
  lean: number;
}

const TONGUE_TICKS = 16;
const TONGUE_REACH_MIN_PX = 34;
const TONGUE_REACH_SPREAD_PX = 44;
/** The ground is seen at a slant: a ring on it is half as tall as wide on screen. */
const GROUND_SQUASH = 0.5;
const TONGUE_LEAN_RAD = 0.95;
const TONGUE_SCALE_MIN = 0.7;
const TONGUE_SCALE_SPREAD = 0.5;
/** A tongue hops this high at mid-throw before it comes down where it lands. */
const TONGUE_HOP_PX = 14;

/** Tongue `i` of burst `seed`, `age` ticks in: flung out along the ground, leaning the way it flies. */
export function burstTongue(seed: number, i: number, age: number, out: BurstTongue): void {
  const t = clamp01(age / TONGUE_TICKS);
  const angle = ((i + frac(seed, i * 4 + 20)) / BURST_TONGUES) * Math.PI * 2;
  const reach = (TONGUE_REACH_MIN_PX + frac(seed, i * 4 + 21) * TONGUE_REACH_SPREAD_PX) * easeOut(t);
  out.x = Math.cos(angle) * reach;
  out.y = Math.sin(angle) * reach * GROUND_SQUASH - Math.sin(t * Math.PI) * TONGUE_HOP_PX;
  out.lean = Math.cos(angle) * TONGUE_LEAN_RAD * (1 - t);
  out.scale = (TONGUE_SCALE_MIN + frac(seed, i * 4 + 22) * TONGUE_SCALE_SPREAD) * (1 - t * t);
  out.alpha = clamp01((1 - t) * 3);
}

const SPLATTER_FROM_TICK = 5;
const SPLATTER_FLARE_TICKS = 4;
const SPLATTER_REACH_MIN_PX = 30;
const SPLATTER_REACH_SPREAD_PX = 52;
const SPLATTER_SCALE_MIN = 0.3;
const SPLATTER_SCALE_SPREAD = 0.3;

/** Spot `i` that burst `seed` set alight round its landing: a small flame that flares up as the fireball
 *  thins and burns down until the burst is over. `x`, `y` are the offset from the landing point. */
export function burstSplatter(
  seed: number,
  i: number,
  age: number,
  out: { x: number; y: number; scale: number; alpha: number },
): void {
  const angle = ((i + frac(seed, i * 4 + 60)) / BURST_SPLATTERS) * Math.PI * 2;
  const reach = SPLATTER_REACH_MIN_PX + frac(seed, i * 4 + 61) * SPLATTER_REACH_SPREAD_PX;
  const from = SPLATTER_FROM_TICK + frac(seed, i * 4 + 62) * SPLATTER_FLARE_TICKS;
  const up = clamp01((age - from) / SPLATTER_FLARE_TICKS);
  const left = clamp01((BURST_TICKS - age) / (BURST_TICKS - from));
  out.x = Math.cos(angle) * reach;
  out.y = Math.sin(angle) * reach * GROUND_SQUASH;
  out.scale = (SPLATTER_SCALE_MIN + frac(seed, i * 4 + 63) * SPLATTER_SCALE_SPREAD) * up * Math.sqrt(left);
  out.alpha = up * clamp01(left * 2);
}

const SPARK_TICKS = 16;
const SPARK_SPEED_MIN = 3;
const SPARK_SPEED_SPREAD = 5;
const SPARK_UP_MIN = 5;
const SPARK_UP_SPREAD = 6;
const SPARK_FALL = 0.5;

/** Spark `i` of burst `seed`, `age` ticks in: its offset from the landing point in world px (y down),
 *  thrown up and out and pulled back down, and how bright it still is. */
export function burstSpark(
  seed: number,
  i: number,
  age: number,
  out: { x: number; y: number; alpha: number },
): void {
  const angle = frac(seed, i * 3 + 1) * Math.PI * 2;
  const speed = SPARK_SPEED_MIN + frac(seed, i * 3 + 2) * SPARK_SPEED_SPREAD;
  const up = SPARK_UP_MIN + frac(seed, i * 3 + 3) * SPARK_UP_SPREAD;
  out.x = Math.cos(angle) * speed * age;
  out.y = Math.sin(angle) * speed * age * GROUND_SQUASH - up * age + SPARK_FALL * age * age;
  out.alpha = clamp01(1 - age / SPARK_TICKS);
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/** Ticks a ground fire takes to flare up behind the fireball, and to die down before it goes out. */
const FIRE_GROW_FROM_TICK = 2;
const FIRE_GROW_TICKS = 6;
const FIRE_DIE_TICKS = 14;

/** How high a ground fire burns, 0..1, `age` ticks after it was lit and `left` ticks before it goes out. */
export function groundFireStrength(age: number, left: number): number {
  return Math.min(clamp01((age - FIRE_GROW_FROM_TICK) / FIRE_GROW_TICKS), clamp01(left / FIRE_DIE_TICKS));
}

/** Flames one ground fire draws: one on the landing point and one on each of the six points round it. */
export const GROUND_FIRE_FLAMES = 7;

const RING_NUDGE_X_PX = 10;
const RING_NUDGE_Y_PX = 6;
const RING_SCALE_MIN = 0.55;
const RING_SCALE_SPREAD = 0.3;

/** Flame `i` of a ground fire: its offset from the landing point in world px and its size. Flame 0 is
 *  the middle one; the ring is nudged per `seed` so no two fires look alike. */
export function groundFireFlame(seed: number, i: number, out: { x: number; y: number; scale: number }): void {
  if (i === 0) {
    out.x = 0;
    out.y = 0;
    out.scale = 1;
    return;
  }
  const side = i <= 2 ? 0 : i <= 4 ? -1 : 1;
  const dx = side === 0 ? (i === 1 ? -1 : 1) : i % 2 === 1 ? -0.5 : 0.5;
  out.x = dx * TILE_HALF_W + (frac(seed, i * 5 + 1) - 0.5) * RING_NUDGE_X_PX;
  out.y = (side * TILE_HALF_H) / 2 + (frac(seed, i * 5 + 2) - 0.5) * RING_NUDGE_Y_PX;
  out.scale = RING_SCALE_MIN + frac(seed, i * 5 + 3) * RING_SCALE_SPREAD;
}

/** How long the flame an arrow leaves where it lands shows, in ticks: on the ground it missed into, and
 *  the shorter flash on what it struck. */
export const ARROW_GROUND_FLAME_TICKS = 16;
export const ARROW_HIT_FLASH_TICKS = 6;
