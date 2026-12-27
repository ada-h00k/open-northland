import { Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { AtlasFrame } from '../../../src/data/sprites/index.js';
import { scarSurface } from '../../../src/gpu/building-damage/surface.js';
import {
  chooseWounds,
  type VehicleWounds,
  woundsOnFrame,
} from '../../../src/gpu/building-damage/vehicle-wounds.js';
import type { ResolvedLayer } from '../../../src/gpu/sprite-pool/layers/resolved-layer.js';

const RGBA = 4;
const SEED = 41;
/** A level deep enough for every wound to show. */
const DEEP = 6;
const FLAME = { from: 20, to: 26 } as const;
/** The atlas is drawn smaller than its pixels, as an upscaled sheet is. */
const SCALE = 0.5;

interface Picture {
  readonly layer: ResolvedLayer;
  readonly pixels: Uint8ClampedArray;
}

/** A timber body 70 px wide and 60 tall over the feet at (0, 0), under a flame `flame` px tall and with
 *  `left` clear px before it: the frame grows with the flame, as a catapult's does. `hue` paints another
 *  body. */
function picture(flame: number, { hue = 0, left = 0 } = {}): Picture {
  const body = { width: 70, height: 60 };
  const margin = 4;
  const width = left + body.width + margin * 2;
  const height = body.height + margin * 2 + flame;
  const pixels = new Uint8ClampedArray(width * height * RGBA);
  for (let y = 0; y < body.height; y++)
    for (let x = 0; x < body.width; x++)
      pixels.set(
        [120 + ((x * 7 + y * 3) % 31) + hue, 80 + (x % 13), 40 + (y % 11), 255],
        ((y + margin + flame) * width + x + left + margin) * RGBA,
      );
  for (let y = 0; y < flame; y++)
    for (let x = FLAME.from; x < FLAME.to; x++)
      pixels.set([255, 200, 60, 255], ((y + margin) * width + x + left + margin) * RGBA);
  const frame: AtlasFrame = {
    x: 0,
    y: 0,
    width,
    height,
    offsetX: -body.width / 2 - margin - left,
    offsetY: -body.height - margin - flame,
  };
  return { layer: { source: new TextureSource({ width, height }), frame, scale: SCALE }, pixels };
}

function choose(wait: Picture, playing: Picture): VehicleWounds {
  const read = (layer: ResolvedLayer) => (layer === wait.layer ? wait.pixels : playing.pixels);
  const wounds = chooseWounds({ wait: wait.layer, playing: playing.layer }, read, SEED);
  if (wounds === undefined) throw new Error('the pictures are readable');
  return wounds;
}

/** The body of `shown` scarred by `wounds`, without the flame and the margins that differ by frame. */
function scarredBody(wounds: VehicleWounds, shown: Picture): Buffer {
  const { frame } = shown.layer;
  const sprite = new Sprite(Texture.EMPTY);
  sprite.position.set(frame.offsetX * SCALE, frame.offsetY * SCALE);
  sprite.scale.set(SCALE);
  const { width, height } = frame;
  const scarred = scarSurface(shown.pixels, width, height, woundsOnFrame(wounds, sprite), DEEP);
  const out: number[] = [];
  for (let y = -60; y < 0; y++)
    for (let x = -35; x < 35; x++) {
      const at = ((y - frame.offsetY) * width + x - frame.offsetX) * RGBA;
      out.push(...scarred.subarray(at, at + RGBA));
    }
  return Buffer.from(out);
}

describe('vehicle wounds', () => {
  it('scars the body alike on every frame of the wait and the drive', () => {
    const wait = picture(9);
    const standing = scarredBody(choose(wait, wait), wait);
    expect(standing.equals(scarredBody({ on: wait.layer, fractures: [] }, wait))).toBe(false);
    for (const [flame, left] of [
      [9, 0],
      [12, 5],
      [7, 2],
    ] as const) {
      const drive = picture(flame, { left });
      expect(scarredBody(choose(wait, drive), drive).equals(standing), `flame ${flame}`).toBe(true);
    }
  });

  it('chooses the wounds of a clip that shows another body on that clip', () => {
    const wait = picture(9);
    const other = picture(9, { hue: 60 });
    expect(choose(wait, other).on).toBe(other.layer);
  });
});
