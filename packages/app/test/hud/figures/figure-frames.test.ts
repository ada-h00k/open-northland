import type { DrawItem, ResolvedLayer } from '@open-northland/render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type FigureFrameImage, FigureFrames } from '../../../src/hud/figures/figure-frames.js';

describe('figure frame images', () => {
  class StubContext {
    constructor(readonly canvas: StubCanvas) {}
    drawImage(): void {}
    putImageData(): void {}
    getImageData(_x: number, _y: number, width: number, height: number) {
      return { data: new Uint8ClampedArray(width * height * 4) };
    }
  }
  class StubCanvas {
    getContext() {
      return new StubContext(this);
    }
    transferToImageBitmap() {
      return { closed: false, close: closeStub };
    }
  }
  function closeStub(this: { closed: boolean }): void {
    this.closed = true;
  }
  class StubImageData {
    readonly data: Uint8ClampedArray;
    constructor(width: number, height: number) {
      this.data = new Uint8ClampedArray(width * height * 4);
    }
  }
  const PALETTE_BYTES = 256 * 3;
  const item = { kind: 'settler', ref: 1 } as DrawItem;
  const isClosed = (frame: FigureFrameImage | null): boolean =>
    frame !== null && 'closed' in frame.image && frame.image.closed === true;
  /** Two frames of this side overfill the store. */
  const LARGE = 1600;

  const layerOf = (side: number) =>
    ({
      source: { resource: new StubCanvas() },
      frame: { x: 0, y: 0, width: side, height: side, offsetX: 0, offsetY: 0 },
      scale: 1,
    }) as unknown as ResolvedLayer;

  function framesWithPalette(): FigureFrames {
    vi.stubGlobal('OffscreenCanvas', StubCanvas);
    vi.stubGlobal('ImageData', StubImageData);
    const frames = new FigureFrames(undefined);
    const colours = new Uint8Array(PALETTE_BYTES);
    // Every layer recolours through one palette, as an indexed settler's do.
    (frames as unknown as { palettes: { of: () => object } }).palettes = {
      of: () => ({ body: colours, head: colours }),
    };
    return frames;
  }

  function resolved(frames: FigureFrames, ...layers: ResolvedLayer[]): (FigureFrameImage | null)[] {
    const out: (FigureFrameImage | null)[] = [];
    expect(frames.resolve(layers, item, out)).toBe(true);
    return out;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers the same image for a frame and palette until the store fills', () => {
    const frames = framesWithPalette();
    const [small, large] = [layerOf(10), layerOf(LARGE)];
    const [first] = resolved(frames, small);
    expect(resolved(frames, small)[0]).toBe(first);
    // The figure that overfills it still draws from every picture it was answered.
    const big = resolved(frames, small, large, layerOf(LARGE));
    expect(big.map(isClosed)).toEqual([false, false, false]);
    expect(resolved(frames, small)[0]).not.toBe(first);
    expect(big.map(isClosed)).toEqual([true, true, true]);
  });

  it('closes the pictures it keeps when it is disposed', () => {
    const frames = framesWithPalette();
    const kept = resolved(frames, layerOf(10));
    frames.dispose();
    expect(kept.map(isClosed)).toEqual([true]);
  });
});
