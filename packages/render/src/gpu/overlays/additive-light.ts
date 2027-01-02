import { BufferImageSource, Texture } from 'pixi.js';
import { frac } from '../../data/effects/index.js';

const RGBA = 4;
const OPAQUE = 255;
/** The random stream that sets a light's place in its period. */
const SEED_PHASE = 0;

/** How far a slow light has swelled at `renderTime`, 0..1; each `seed` runs out of step with its
 *  neighbours, so a group does not pulse as one. */
export function swell(renderTime: number, periodTicks: number, seed: number): number {
  const turn = (renderTime / periodTicks + frac(seed, SEED_PHASE)) * Math.PI * 2;
  return (1 + Math.sin(turn)) / 2;
}

/** A white light `width` x `height` px whose strength `strengthAt` gives, across from -1 to 1 and down from 0 to
 *  1. `cover` is the share of its strength that hides what it lies on: at 0 it only adds to it. */
export function softLight(
  width: number,
  height: number,
  cover: number,
  strengthAt: (across: number, down: number) => number,
): Texture {
  const pixels = new Uint8Array(width * height * RGBA);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * RGBA;
      const light = OPAQUE * strengthAt((2 * x) / (width - 1) - 1, y / (height - 1));
      pixels.fill(light, at, at + RGBA - 1);
      pixels[at + RGBA - 1] = light * cover;
    }
  }
  const source = new BufferImageSource({
    resource: pixels,
    width,
    height,
    alphaMode: 'premultiplied-alpha',
    scaleMode: 'linear',
  });
  return new Texture({ source });
}

/** A white light `framePx` wide whose strength `profile` gives from its middle (0) to its rim (1). Its
 *  alpha stays zero, so in the premultiplied batch it adds to what it covers without a blend mode of its
 *  own. */
export function additiveLight(framePx: number, profile: (radius: number) => number): Texture {
  return softLight(framePx, framePx, 0, (across, down) => profile(Math.hypot(across, 2 * down - 1)));
}
