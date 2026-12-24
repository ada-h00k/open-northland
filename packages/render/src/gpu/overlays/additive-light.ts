import { BufferImageSource, Texture } from 'pixi.js';

const RGBA = 4;
const OPAQUE = 255;

/** A white light `framePx` wide whose strength `profile` gives from its middle (0) to its rim (1). Its
 *  alpha stays zero, so in the premultiplied batch it adds to what it covers without a blend mode of its
 *  own. */
export function additiveLight(framePx: number, profile: (radius: number) => number): Texture {
  const pixels = new Uint8Array(framePx * framePx * RGBA);
  const middle = (framePx - 1) / 2;
  for (let y = 0; y < framePx; y++) {
    for (let x = 0; x < framePx; x++) {
      const at = (y * framePx + x) * RGBA;
      const light = OPAQUE * profile(Math.hypot(x - middle, y - middle) / middle);
      pixels.fill(light, at, at + RGBA - 1);
    }
  }
  const source = new BufferImageSource({
    resource: pixels,
    width: framePx,
    height: framePx,
    alphaMode: 'premultiplied-alpha',
    scaleMode: 'linear',
  });
  return new Texture({ source });
}
