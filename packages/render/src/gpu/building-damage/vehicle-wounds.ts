import type { Sprite } from 'pixi.js';
import type { AtlasFrame } from '../../data/sprites/index.js';
import type { ResolvedLayer } from '../sprite-pool/layers/resolved-layer.js';
import { analyseSurface, type Fracture } from './surface.js';

/** The pictures a vehicle's damage is placed by, whatever frame of its clip it shows: the first of its wait
 *  at its facing and the first of the clip it plays. */
export interface VehicleStillLayers {
  readonly wait: ResolvedLayer;
  readonly playing: ResolvedLayer;
}

/** A vehicle's wounds, in the pixels of the still picture they were chosen on. */
export interface VehicleWounds {
  readonly on: ResolvedLayer;
  readonly fractures: readonly Fracture[];
}

type Pixels = Uint8ClampedArray;

const RGBA = 4;
const SOLID_ALPHA = 128;
/** Two pictures show one body when this share of their pixels is the same. In the shipped vehicles a
 *  body's wait and drive share 0.71 and more, two facings or two different bodies 0.32 and less. */
const SAME_BODY_SHARE = 0.5;

/**
 * Choose the wounds of a vehicle's body once for every frame it plays, so they hold their place while its
 * wheels turn and its fires flicker. The wait's wounds serve the clip too where both show the same body, so
 * nothing moves as the vehicle starts, stops or shoots; a clip of another body has wounds of its own.
 * Undefined where a picture cannot be read.
 */
export function chooseWounds(
  stills: VehicleStillLayers,
  read: (layer: ResolvedLayer) => Pixels | null,
  seed: number,
): VehicleWounds | undefined {
  const { wait, playing } = stills;
  const waiting = read(wait);
  const moving = playing.frame === wait.frame ? waiting : read(playing);
  if (moving === null) return undefined;
  const shared = waiting !== null && showsSameBody(waiting, wait.frame, moving, playing.frame);
  const on = shared ? wait : playing;
  const { width, height } = on.frame;
  return { on, fractures: analyseSurface(shared ? waiting : moving, width, height, seed) };
}

/** Whether `a` and `b`, laid over each other by their feet, are for the most part the same picture. */
function showsSameBody(a: Pixels, frameA: AtlasFrame, b: Pixels, frameB: AtlasFrame): boolean {
  if (frameA === frameB) return true;
  const dx = frameA.offsetX - frameB.offsetX;
  const dy = frameA.offsetY - frameB.offsetY;
  let same = 0;
  let solidA = 0;
  for (let y = 0; y < frameA.height; y++) {
    for (let x = 0; x < frameA.width; x++) {
      const at = (y * frameA.width + x) * RGBA;
      if ((a[at + 3] ?? 0) < SOLID_ALPHA) continue;
      solidA++;
      const bx = x + dx;
      const by = y + dy;
      if (bx < 0 || by < 0 || bx >= frameB.width || by >= frameB.height) continue;
      const other = (by * frameB.width + bx) * RGBA;
      if ((b[other + 3] ?? 0) < SOLID_ALPHA) continue;
      if (a[at] === b[other] && a[at + 1] === b[other + 1] && a[at + 2] === b[other + 2]) same++;
    }
  }
  let solidB = 0;
  for (let at = 3; at < b.length; at += RGBA) if ((b[at] ?? 0) >= SOLID_ALPHA) solidB++;
  return same >= Math.max(solidA, solidB) * SAME_BODY_SHARE;
}

/** `wounds` in the pixels of the frame `sprite` shows: at the same place over the vehicle's feet. */
export function woundsOnFrame(wounds: VehicleWounds, sprite: Sprite): readonly Fracture[] {
  const { frame, scale } = wounds.on;
  const dx = Math.round((frame.offsetX * scale - sprite.x) / sprite.scale.x);
  const dy = Math.round((frame.offsetY * scale - sprite.y) / sprite.scale.y);
  if (dx === 0 && dy === 0) return wounds.fractures;
  return wounds.fractures.map((f) => ({ ...f, x: f.x + dx, y: f.y + dy }));
}
