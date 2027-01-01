import { clamp01 } from '../math.js';
import { RAGE_UNIT } from './rage.js';
import { frac } from './random.js';

/**
 * A body the thunder amulet's lightning holds: it flashes, trembles and has sparks run over it, an Open
 * Northland addition. Times in sim ticks, tuned by eye.
 */

/** TEMPORARY: the looks the owner chooses between; the two he leaves go with `?shock=`. */
export const SHOCK_LOOKS = ['flash', 'negative', 'skeleton'] as const;
export type ShockLook = (typeof SHOCK_LOOKS)[number];
const asked = new URLSearchParams(globalThis.location?.search ?? '').get('shock');
const shockLook: ShockLook = SHOCK_LOOKS.find((look) => look === asked) ?? 'skeleton';

/** A drawn body as the shock reads it (`DrawItem.shocked`). */
export interface ShockSource {
  readonly ref: number;
  readonly shocked?: boolean;
}

/** A shock rides above the rage in the packed `aFrost` slot; the sum stays exact in a 32-bit float. */
export const SHOCK_UNIT = RAGE_UNIT * 32;
/** What one beat of a shock makes of the body: white light all over it, a dark figure, or its own picture
 *  with light and dark turned round; 0 leaves it as it is. `bones` is the glow of the skeleton in it. */
export const SHOCK_COAT = { lit: 1, dark: 2, negative: 3, bones: 4 } as const;
type ShockCoat = 0 | (typeof SHOCK_COAT)[keyof typeof SHOCK_COAT];

/** The beats a shocked body runs through, one a tick, by look. */
const SHOCK_BEATS: Readonly<Record<ShockLook, readonly ShockCoat[]>> = {
  flash: [SHOCK_COAT.lit, SHOCK_COAT.dark, SHOCK_COAT.lit, 0],
  negative: [SHOCK_COAT.negative, SHOCK_COAT.negative, SHOCK_COAT.lit, 0],
  skeleton: [SHOCK_COAT.dark, SHOCK_COAT.dark, SHOCK_COAT.lit],
};

/** The coat `source` wears at `time`; each body runs its beats from a place of its own. */
function shockCoat(source: ShockSource, time: number): ShockCoat {
  if (source.shocked !== true) return 0;
  const beats = SHOCK_BEATS[shockLook];
  return beats[(Math.floor(time) + source.ref) % beats.length] ?? 0;
}

/** The shock part of a body's `aFrost` value at `time`, or 0 for none. */
export function packedShock(source: ShockSource, time: number): number {
  return shockCoat(source, time) * SHOCK_UNIT;
}

/** Whether the skeleton shows through the body `ref` at `time`. */
export function showsSkeleton(ref: number, time: number): boolean {
  return shockLook === 'skeleton' && shockCoat({ ref, shocked: true }, time) === SHOCK_COAT.dark;
}

/** World px a shocked body shakes to either side of where it stands, a side a tick. */
const TREMBLE_PX = 1;

export function shockTremble(source: ShockSource, tick: number): number {
  if (source.shocked !== true) return 0;
  return (tick + source.ref) % 2 === 0 ? TREMBLE_PX : -TREMBLE_PX;
}

/** How long a bolt shows, in ticks: a strike, a second one down another channel, and its fading. */
export const BOLT_TICKS = 6;
const BOLT_RESTRIKE_AT = 2;
const BOLT_GAP_FROM = 1.2;
const BOLT_GAP_LIGHT = 0.25;
const BOLT_FADES_FROM = 3.2;

/** A bolt `age` ticks old: which of its two channels shows, and how bright. */
export function boltPose(age: number): { readonly channel: 0 | 1; readonly light: number } {
  if (age < BOLT_RESTRIKE_AT) return { channel: 0, light: age < BOLT_GAP_FROM ? 1 : BOLT_GAP_LIGHT };
  return { channel: 1, light: 1 - clamp01((age - BOLT_FADES_FROM) / (BOLT_TICKS - BOLT_FADES_FROM)) };
}

/** How long the sparks of an electric blow show, in ticks. */
export const SPARK_TICKS = 3;
/** The arcs at once on a body: a shock's, and the sparks of an electric blow. */
export const SHOCK_ARCS = 3;
export const SPARK_ARCS = 2;
/** An arc jumps to another place this many times a tick. */
const ARC_JUMPS_PER_TICK = 1;
const ARC_STREAMS = 5;

export interface ArcPose {
  /** Where the arc's middle lies, as shares of the body's half width and its height from the top. */
  x: number;
  y: number;
  /** Which painted arc, and whether mirrored. */
  variant: number;
  mirrored: boolean;
  light: number;
}

/** Arc `arc` on the body `seed` at `time`, written to `out`. */
export function arcPose(time: number, seed: number, arc: number, out: ArcPose): void {
  const jump = Math.floor(time * ARC_JUMPS_PER_TICK);
  const stream = (jump * SHOCK_ARCS + arc) * ARC_STREAMS;
  out.x = frac(seed, stream) * 2 - 1;
  out.y = (arc + frac(seed, stream + 1)) / SHOCK_ARCS;
  out.variant = Math.floor(frac(seed, stream + 2) * ARC_VARIANTS);
  out.mirrored = frac(seed, stream + 3) < 0.5;
  out.light = 0.6 + 0.4 * frac(seed, stream + 4);
}

/** The painted arcs there are (`lightning-sheet.ts`). */
export const ARC_VARIANTS = 8;
