import { clamp01 } from '../math.js';
import { type LightningPath, type LightningPoint, lightningPaths } from './lightning-channel.js';
import { frac } from './random.js';
import { ARC_VARIANTS } from './shock.js';

/**
 * The thunder amulet's lightning painted at the map's own pixel size, as premultiplied RGBA strips: the bolt
 * that comes down from the sky and the small arcs that run over a struck body. Authored.
 */

const RGBA = 4;
const BYTE_MAX = 255;

export const BOLT_FRAME_WIDTH = 220;
export const BOLT_FRAME_HEIGHT = 560;
export const BOLT_VARIANTS = 5;
/** Where a bolt's foot lies in its frame, px. */
export const BOLT_FOOT = { x: BOLT_FRAME_WIDTH / 2, y: BOLT_FRAME_HEIGHT - 6 } as const;
/** The bolt's top leans at most this far to either side of its foot, and comes out of nothing over this
 *  share of its height. */
const BOLT_LEAN_PX = 46;
const BOLT_FADE_IN_SHARE = 0.4;
const BOLT_SHAPE = { displacement: 0.1, levels: 7, branchReach: 0.45 } as const;
const BOLT_SEED = 0x51ab;

export const ARC_FRAME_PX = 26;
const ARC_SHAPE = { displacement: 0.34, levels: 3, branchReach: 0 } as const;
/** Half the length of the shortest and the longest arc, px. */
const ARC_HALF_LENGTH = { min: 6, max: 11 } as const;
const ARC_SEED = 0x2e17;

/** The light across a channel, by the distance from its middle in px: a white core, a pale blue edge and an
 *  indigo glow. `cover` is the share of the light that hides the ground, so a bolt shows on snow too. */
const PROFILE = [
  { within: 0.75, colour: [255, 255, 255], light: 1, cover: 1 },
  { within: 1.6, colour: [176, 198, 255], light: 0.85, cover: 0.8 },
  { within: 2.8, colour: [104, 112, 255], light: 0.42, cover: 0.55 },
  { within: 4.6, colour: [88, 84, 236], light: 0.14, cover: 0.5 },
] as const;
const PROFILE_REACH = 4.6;
/** How thick and bright a branch of each generation is beside the main channel. */
const GENERATION_WIDTH = [1, 0.62, 0.5] as const;
const GENERATION_LIGHT = [1, 0.7, 0.5] as const;
/** An arc on a body beside the bolt's main channel. */
const ARC_WIDTH = 0.7;

interface Strip {
  readonly pixels: Uint8Array;
  readonly stripWidth: number;
  readonly left: number;
  readonly frameWidth: number;
  readonly frameHeight: number;
}

/** {@link BOLT_VARIANTS} bolts side by side. */
export function paintBolts(): Uint8Array {
  const stripWidth = BOLT_FRAME_WIDTH * BOLT_VARIANTS;
  const pixels = new Uint8Array(stripWidth * BOLT_FRAME_HEIGHT * RGBA);
  for (let variant = 0; variant < BOLT_VARIANTS; variant++) {
    let k = 0;
    const draw = (): number => frac(BOLT_SEED + variant, k++);
    const top: LightningPoint = [BOLT_FOOT.x + (draw() * 2 - 1) * BOLT_LEAN_PX, 0];
    const paths = lightningPaths(top, [BOLT_FOOT.x, BOLT_FOOT.y], { ...BOLT_SHAPE, draw });
    const strip = {
      pixels,
      stripWidth,
      left: variant * BOLT_FRAME_WIDTH,
      frameWidth: BOLT_FRAME_WIDTH,
      frameHeight: BOLT_FRAME_HEIGHT,
    };
    const fadeIn = BOLT_FRAME_HEIGHT * BOLT_FADE_IN_SHARE;
    for (const path of paths) paintPath(strip, path, 1, (y) => clamp01(y / fadeIn));
  }
  return pixels;
}

/** {@link ARC_VARIANTS} arcs side by side, each through the middle of its frame. */
export function paintArcs(): Uint8Array {
  const stripWidth = ARC_FRAME_PX * ARC_VARIANTS;
  const pixels = new Uint8Array(stripWidth * ARC_FRAME_PX * RGBA);
  const middle = ARC_FRAME_PX / 2;
  for (let variant = 0; variant < ARC_VARIANTS; variant++) {
    let k = 0;
    const draw = (): number => frac(ARC_SEED + variant, k++);
    const half = ARC_HALF_LENGTH.min + draw() * (ARC_HALF_LENGTH.max - ARC_HALF_LENGTH.min);
    const angle = draw() * Math.PI;
    const dx = Math.cos(angle) * half;
    const dy = Math.sin(angle) * half;
    const strip = {
      pixels,
      stripWidth,
      left: variant * ARC_FRAME_PX,
      frameWidth: ARC_FRAME_PX,
      frameHeight: ARC_FRAME_PX,
    };
    const from: LightningPoint = [middle - dx, middle - dy];
    for (const path of lightningPaths(from, [middle + dx, middle + dy], { ...ARC_SHAPE, draw })) {
      paintPath(strip, path, ARC_WIDTH, () => 1);
    }
  }
  return pixels;
}

/** Paint `path` into the strip's frame, `lightAt` a height; where two strokes meet the brighter stands. */
function paintPath(
  strip: Strip,
  { points, generation }: LightningPath,
  width: number,
  lightAt: (y: number) => number,
): void {
  const wide = width * (GENERATION_WIDTH[generation] ?? GENERATION_WIDTH[2]);
  const bright = GENERATION_LIGHT[generation] ?? GENERATION_LIGHT[2];
  const reach = PROFILE_REACH * wide;
  const last = points.length - 1;
  for (let i = 1; i <= last; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a === undefined || b === undefined) continue;
    // A branch thins out towards its tip.
    const along = generation === 0 ? 1 : 1 - (i - 1) / last;
    const right = Math.min(strip.frameWidth - 1, Math.ceil(Math.max(a[0], b[0]) + reach));
    const bottom = Math.min(strip.frameHeight - 1, Math.ceil(Math.max(a[1], b[1]) + reach));
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - reach)); y <= bottom; y++) {
      const light = bright * along * lightAt(y);
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - reach)); x <= right; x++) {
        const distance = distanceToSegment(x + 0.5, y + 0.5, a, b) / wide;
        const ring = PROFILE.find((step) => distance <= step.within);
        if (ring !== undefined) brighten(strip, x, y, ring, ring.light * light);
      }
    }
  }
}

function brighten(strip: Strip, x: number, y: number, ring: (typeof PROFILE)[number], light: number): void {
  const at = (y * strip.stripWidth + strip.left + x) * RGBA;
  for (let c = 0; c < ring.colour.length; c++) {
    strip.pixels[at + c] = Math.max(strip.pixels[at + c] ?? 0, (ring.colour[c] ?? 0) * light);
  }
  const cover = BYTE_MAX * light * ring.cover;
  strip.pixels[at + RGBA - 1] = Math.max(strip.pixels[at + RGBA - 1] ?? 0, cover);
}

function distanceToSegment(x: number, y: number, a: LightningPoint, b: LightningPoint): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}
