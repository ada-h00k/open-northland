import { BufferImageSource, Rectangle, Texture } from 'pixi.js';
import { markMagnifiedTexture, markPixelArtSource } from '../pixel-art/registry.js';

/** Frames of one size painted by our own code, side by side in rows, as premultiplied RGBA bytes. */
export interface SheetPainting {
  readonly pixels: Uint8Array;
  /** Texels a frame measures. */
  readonly frameWidth: number;
  readonly frameHeight: number;
  /** 1 when absent, as is {@link rows}. */
  readonly columns?: number;
  readonly rows?: number;
  /** `linear` when absent, `nearest` for {@link pixelArt}. */
  readonly scaleMode?: 'linear' | 'nearest';
  /** Whether the frames are pixel art the world batch magnifies like the atlas sprites. */
  readonly pixelArt?: boolean;
}

/**
 * The textures of a painted sheet, painted on first use: a game that never shows them never builds them.
 * The bytes stay in memory, from which Pixi uploads the sheet again after a lost context.
 */
export class PaintedSheet {
  private source: BufferImageSource | undefined;
  private readonly frames: Texture[] = [];

  constructor(private readonly paint: () => SheetPainting) {}

  /** Frame `index`, counted along the rows. */
  frame(index = 0): Texture {
    if (this.source === undefined) this.build();
    return this.frames[index] ?? Texture.EMPTY;
  }

  /** Free the textures; the sprites that draw them go first. */
  destroy(): void {
    for (const frame of this.frames) frame.destroy();
    this.frames.length = 0;
    this.source?.destroy();
    this.source = undefined;
  }

  private build(): void {
    const {
      pixels,
      frameWidth,
      frameHeight,
      columns = 1,
      rows = 1,
      pixelArt = false,
      scaleMode = pixelArt ? 'nearest' : 'linear',
    } = this.paint();
    const source = new BufferImageSource({
      resource: pixels,
      width: frameWidth * columns,
      height: frameHeight * rows,
      alphaMode: 'premultiplied-alpha',
      scaleMode,
    });
    if (pixelArt) markPixelArtSource(source);
    this.source = source;
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const frame = new Rectangle(column * frameWidth, row * frameHeight, frameWidth, frameHeight);
        const texture = new Texture({ source, frame });
        markMagnifiedTexture(texture); // a no-op unless the sheet is pixel art
        this.frames.push(texture);
      }
  }
}
