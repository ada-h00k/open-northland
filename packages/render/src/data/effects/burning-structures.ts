import type { BlazeSize } from '@open-northland/data';
import { clamp, clamp01, cycle, lerp, smoothstep } from '../math.js';
import { COLLAPSE_SMOKE_LEAD_TICKS, COLLAPSE_TICKS } from './collapse.js';
import { frac } from './random.js';
import { ROOF_FIRE_FRAMES } from './roof-fire.js';
import type { FireSeat } from './roof-seats.js';

// How fire on a building or a vehicle (`Ablaze`) spreads, stands and dies down. Our own effect, every number
// tuned by eye; `roof-fire.ts` bakes the flames and `roof-seats.ts` says where they stand.

/** How a structure burns between frames: the sim's fire, eased, so it spreads and dies down. */
export interface StructureBlaze {
  /** The share of its seats alight, 0..1, towards the {@link SPREAD_OF} the fire's size. */
  spread: number;
  /** How much of its light and height the fire has, 0..1, towards the {@link HEAT_OF} its size. */
  heat: number;
  /** How black the roof is, 0..1. It outlives the fire. */
  char: number;
  /** The hitpoints still to burn off as last seen: more of them is another fiery blow. */
  pending: number;
  /** Render times of the last frame, of the last fiery blow, and of its fall, if it fell while burning. */
  at: number;
  flaredAt: number;
  fellAt: number | undefined;
}

const SPREAD_OF: Readonly<Record<BlazeSize, number>> = { small: 0.4, big: 1 };
const HEAT_OF: Readonly<Record<BlazeSize, number>> = { small: 0.5, big: 1 };
/** Ticks the fire takes from the first flame to the whole roof, and from there to go out. */
const SPREAD_TICKS = 32;
const DIE_TICKS = 32;
const HEAT_TICKS = 20;
/** Ticks the roof takes to blacken, and the black to wear off once the fire is out. */
const CHAR_TICKS = 50;
const CLEAR_TICKS = 200;
const FLARE_TICKS = 10;

/** The fire a blow has just lit, or with `standing` one that has burned for a while unseen. */
export function caughtStructure(
  size: BlazeSize,
  pending: number,
  renderTime: number,
  standing: boolean,
): StructureBlaze {
  return {
    spread: standing ? SPREAD_OF[size] : 0,
    heat: standing ? HEAT_OF[size] : HEAT_OF.small,
    char: standing ? SPREAD_OF[size] : 0,
    pending,
    at: renderTime,
    flaredAt: standing ? renderTime - FLARE_TICKS : renderTime,
    fellAt: undefined,
  };
}

/** `from` moved towards `to`, by at most `up` a step when it grows and `down` when it shrinks. */
const towards = (from: number, to: number, up: number, down: number): number =>
  from + clamp(to - from, -down, up);

/** Bring `blaze` to `renderTime`; `size` and `pending` are the sim's, null and 0 once the fire is out. */
export function easeStructure(
  blaze: StructureBlaze,
  size: BlazeSize | null,
  pending: number,
  renderTime: number,
): void {
  const step = Math.max(0, renderTime - blaze.at);
  const spread = size === null ? 0 : SPREAD_OF[size];
  blaze.spread = towards(blaze.spread, spread, step / SPREAD_TICKS, step / DIE_TICKS);
  if (size !== null) blaze.heat = towards(blaze.heat, HEAT_OF[size], step / HEAT_TICKS, step / HEAT_TICKS);
  blaze.char = towards(blaze.char, blaze.spread, step / CHAR_TICKS, step / CLEAR_TICKS);
  // A clock set back leaves the last blow ahead of it.
  blaze.flaredAt = pending > blaze.pending ? renderTime : Math.min(blaze.flaredAt, renderTime);
  blaze.pending = pending;
  blaze.at = renderTime;
}

/** 1 just after a fiery blow, falling to 0. */
export function structureFlare({ at, flaredAt }: StructureBlaze): number {
  return clamp01(1 - (at - flaredAt) / FLARE_TICKS);
}

/** How far the fallen structure under a fire has sunk, 0..1, at the pace its picture falls apart
 *  (`collapseProgress`); 0 while it stands. */
export function structureFall({ at, fellAt }: StructureBlaze): number {
  return fellAt === undefined ? 0 : clamp01((at - fellAt - COLLAPSE_SMOKE_LEAD_TICKS) / COLLAPSE_TICKS) ** 2;
}

/** The share of the spread over which one seat goes from its first lick to its full flame. */
const CATCHING = 0.25;

/** How far the seat `order` of the way from where the fire began is alight, 0..1. */
export function seatLit(order: number, spread: number): number {
  return smoothstep(0, 1, (spread - order * (1 - CATCHING)) / CATCHING);
}

/** The place of each seat in the order they catch, 0..1: by distance from the seat on the ridge where the
 *  fire begins. */
export function spreadOrder(seats: readonly FireSeat[], seed: number): readonly number[] {
  const ridge = seats.filter((seat) => seat.on === 'ridge');
  const from = ridge[Math.floor(frac(seed, 7) * ridge.length)] ?? seats[0];
  if (from === undefined) return [];
  const away = seats.map((seat) => Math.hypot(seat.x - from.x, seat.y - from.y));
  const nearer = [...away].sort((a, b) => a - b);
  return away.map((d) => nearer.indexOf(d) / Math.max(1, seats.length - 1));
}

const FRAMES_PER_TICK = 1.7;

/** The frame of the loop a flame shows; each `seed` runs its own part of it. */
export function roofFireFrame(seed: number, renderTime: number): number {
  const at = Math.floor(renderTime * FRAMES_PER_TICK + frac(seed, 0) * ROOF_FIRE_FRAMES);
  return ((at % ROOF_FIRE_FRAMES) + ROOF_FIRE_FRAMES) % ROOF_FIRE_FRAMES;
}

/** Ticks one puff takes to rise, and how far its column stands over the roof at full heat. */
const PUFF_TICKS = 60;
const PUFF_RISE_PX = 150;
const PUFF_SPREAD_PX = 9;
/** World px a full wind blows a puff by the end of its rise, and the power that bends the column. */
const PUFF_WIND_PX = 86;
const PUFF_BEND = 1.5;
const PUFF_FROM_PX = 10;
const PUFF_TO_PX = 34;

export interface FirePuff {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  /** 0 at birth, 1 where it thins out. */
  age: number;
}

/** Puff `i` of `count` over one seat of a fire, px from the seat; `wind` is signed, 1 a full one. */
export function firePuff(
  seed: number,
  i: number,
  count: number,
  renderTime: number,
  wind: number,
  heat: number,
  out: FirePuff,
): void {
  const turn = renderTime / PUFF_TICKS + i / count + frac(seed, 3);
  const t = cycle(turn);
  // Each rise takes another path.
  const path = frac(seed + Math.floor(turn) * 13, 20 + i) - 0.5;
  const curl = Math.sin(t * 5 + path * 12) * 3 * t;
  out.age = t;
  out.x = path * PUFF_SPREAD_PX * (1 + 2 * t) + curl + wind * PUFF_WIND_PX * t ** PUFF_BEND;
  out.y = -PUFF_RISE_PX * lerp(0.55, 1, heat) * t * (1 - 0.35 * Math.abs(wind));
  out.radius = lerp(PUFF_FROM_PX, PUFF_TO_PX, Math.sqrt(t)) * lerp(0.75, 1.1, heat) * (1 + path * 0.3);
  out.alpha = Math.min(1, t * 6) * (1 - t) ** 1.2;
}
