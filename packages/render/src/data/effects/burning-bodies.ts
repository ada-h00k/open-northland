import { components, TICKS_PER_SECOND } from '@open-northland/sim';
import { clamp, clamp01, lerp } from '../math.js';
import { BODY_FIRE_FRAMES, BODY_FIRE_MAN, type BodyFire } from './body-fire.js';
import { frac } from './random.js';
import { SHOCK_COAT, SHOCK_UNIT, type ShockSource } from './shock.js';

// How fire on a living body (`Ablaze`) stands, moves and dies down. Our own presentation, every number tuned
// by eye; `body-fire.ts` bakes the flames themselves.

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
  /** Ticks between the last two frames. */
  step: number;
  /** The body as it was last drawn, eased, so a raised weapon does not pump its fire: its feet's x, its
   *  drift in px per tick, its height and width. All absent before the first sight of it. */
  body: { x: number; drift: number; height: number; width: number } | undefined;
}

/** Ticks a fire takes to rise to its full strength or die down from it. */
const EASE_TICKS = 8;
const FLARE_TICKS = 8;
const FLARE_GROWTH = 0.28;
/** What the weakest fire shows of the strongest. */
const LEVEL_MIN = 0.3;
/** The level from which the strong fire burns. */
const STRONG_FROM = 0.6;

/** The fire that has just caught on a body, out of the blow that lit it. */
export function caughtBlaze(pending: number, renderTime: number): BodyBlaze {
  return { level: 0, pending, at: renderTime, flaredAt: renderTime, step: 0, body: undefined };
}

/** Bring `blaze` to `renderTime`; `strength` and `pending` are the sim's, both 0 once the fire is out. */
export function easeBlaze(blaze: BodyBlaze, strength: number, pending: number, renderTime: number): void {
  const target =
    strength <= 0 ? 0 : LEVEL_MIN + (1 - LEVEL_MIN) * clamp01((strength - 1) / (WOUND_STRENGTH_STEPS - 1));
  blaze.step = Math.max(0, renderTime - blaze.at);
  const most = blaze.step / EASE_TICKS;
  blaze.level += clamp(target - blaze.level, -most, most);
  // A clock set back leaves the last blow ahead of it.
  blaze.flaredAt = pending > blaze.pending ? renderTime : Math.min(blaze.flaredAt, renderTime);
  blaze.pending = pending;
  blaze.at = renderTime;
}

/** Ticks over which the fire takes on a body's new size and pace. */
const SIZE_TICKS = 12;
const DRIFT_TICKS = 4;

/** Tell `blaze` where its body is drawn this frame, and how large. */
export function followBody(blaze: BodyBlaze, x: number, height: number, width: number): void {
  const { body, step } = blaze;
  if (body === undefined) {
    blaze.body = { x, drift: 0, height, width };
    return;
  }
  if (step <= 0) return;
  const resized = clamp01(step / SIZE_TICKS);
  body.height = lerp(body.height, height, resized);
  body.width = lerp(body.width, width, resized);
  body.drift = lerp(body.drift, (x - body.x) / step, clamp01(step / DRIFT_TICKS));
  body.x = x;
}

/** 1 just after a fiery blow, falling to 0. */
export function blazeFlare({ at, flaredAt }: BodyBlaze): number {
  return clamp01(1 - (at - flaredAt) / FLARE_TICKS);
}

/** The sizes a fire stays within, against a man's. A person's tall helmet or raised weapon hardly grows it. */
const SIZE_MIN = 0.55;
const ARMED_SIZE_MAX = 1.1;
const BEAST_SIZE_MAX = 2.2;
/** How wide a body one fire covers, and how many a long beast carries side by side at most. */
const FIRE_COVERS_PX = 24;
const MOST_FIRES = 3;
/** How much of a beast's drawn width its fires spread over. */
const FIRES_SPREAD = 0.6;
/** A fire just catching or nearly out, against a standing one. */
const CATCHING_HEIGHT = 0.3;
const CATCHING_WIDTH = 0.75;
/** How much higher a fire stands at the top of its strengths than at their foot. */
const STRENGTH_GROWTH = 0.14;
/** Radians the flames trail a body per px it drifts in a tick, and at most. */
const LEAN_PER_DRIFT = 0.045;
const LEAN_MAX = 0.17;
const FRONT_ALPHA_MIN = 0.65;

export interface BlazePose {
  /** The fire behind the body. */
  fire: BodyFire;
  /** The body's size against the one the flames were fed along. */
  size: number;
  /** Fires side by side and the px between them. */
  fires: number;
  gap: number;
  scaleX: number;
  scaleY: number;
  lean: number;
  alpha: number;
  frontAlpha: number;
}

/** How the fire of `blaze` stands on its body; `armed` for a person, whose weapon stretches what is drawn. */
export function poseBlaze(blaze: BodyBlaze, armed: boolean, out: BlazePose): void {
  const { level, body } = blaze;
  const height = body?.height ?? BODY_FIRE_MAN;
  const width = body?.width ?? 0;
  const size = clamp(height / BODY_FIRE_MAN, SIZE_MIN, armed ? ARMED_SIZE_MAX : BEAST_SIZE_MAX);
  const strong = level >= STRONG_FROM;
  const within = strong
    ? (level - STRONG_FROM) / (1 - STRONG_FROM)
    : clamp01((level - LEVEL_MIN) / (STRONG_FROM - LEVEL_MIN));
  const caught = clamp01(level / LEVEL_MIN);
  const flare = 1 + FLARE_GROWTH * blazeFlare(blaze);
  out.fire = strong ? 'strong' : 'faint';
  out.size = size;
  out.fires = armed ? 1 : clamp(Math.round(width / (FIRE_COVERS_PX * size)), 1, MOST_FIRES);
  out.gap = out.fires > 1 ? (width * FIRES_SPREAD) / (out.fires - 1) : 0;
  out.scaleX = size * lerp(CATCHING_WIDTH, 1, caught);
  out.scaleY = size * lerp(CATCHING_HEIGHT, 1, caught) * (1 + STRENGTH_GROWTH * (within - 0.5)) * flare;
  out.lean = clamp((body?.drift ?? 0) * LEAN_PER_DRIFT, -LEAN_MAX, LEAN_MAX);
  out.alpha = clamp01(2 * caught);
  out.frontAlpha = out.alpha * lerp(FRONT_ALPHA_MIN, 1, level);
}

const BODY_FRAMES_PER_TICK = 2;

/** The frame of the loop a fire shows; each `seed` runs its own part of it. */
export function bodyFireFrame(seed: number, renderTime: number): number {
  const at = Math.floor(renderTime * BODY_FRAMES_PER_TICK + frac(seed, 0) * BODY_FIRE_FRAMES);
  return ((at % BODY_FIRE_FRAMES) + BODY_FIRE_FRAMES) % BODY_FIRE_FRAMES;
}

/** A burning body's own colours, lit by its flames. */
export interface BurnSource extends ShockSource {
  /** How hot the fire on it is, 0..1 (`DrawItem.ablaze`). */
  readonly ablaze?: number;
}

/** What a faint fire lights a body to, and the seconds over which the light dies with the fire. */
const HEAT_MIN = 0.55;
const COOLING_SECONDS = 0.75;

/** How hot a fire of `strength` with `pending` of its hitpoints left is, 0..1. */
export function burnHeat(strength: number, pending: number, perSecond: number): number {
  const full = lerp(HEAT_MIN, 1, clamp01((strength - 1) / (WOUND_STRENGTH_STEPS - 1)));
  return perSecond > 0 ? full * clamp01(pending / (perSecond * COOLING_SECONDS)) : full;
}

/** The steps of a fire's light: what a 32-bit float leaves exact past a shock's coats. */
export const BURN_STEPS = 31 - SHOCK_COAT.bones;
const BURN_FLICKER = 0.3;
const FLICKER_HZ = 5;
const FLICKER_HZ_FAST = 12;

/** The burn part of a body's `aFrost` value at `time` ticks, or 0 for none. It shares a shock's place there, so a
 *  body the lightning holds, which outshines its fire, has none. */
export function packedBurn(source: BurnSource, time: number): number {
  const steps = source.shocked === true ? 0 : burnSteps(source, time);
  return steps === 0 ? 0 : (SHOCK_COAT.bones + steps) * SHOCK_UNIT;
}

/** The flickering light of a fire at `time` ticks in steps, 0 off a fire. */
function burnSteps(source: BurnSource, time: number): number {
  if (source.ablaze === undefined || source.ablaze <= 0) return 0;
  const turns = (2 * Math.PI * time) / TICKS_PER_SECOND;
  const phase = frac(source.ref, 1) * 2 * Math.PI;
  const wave =
    0.6 * Math.sin(turns * FLICKER_HZ + phase) + 0.4 * Math.sin(turns * FLICKER_HZ_FAST + 2 * phase);
  const light = source.ablaze * (1 - BURN_FLICKER * (0.5 - 0.5 * wave));
  return Math.max(1, Math.round(light * BURN_STEPS));
}
