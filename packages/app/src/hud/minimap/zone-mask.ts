import { cellAnchorNode } from '@open-northland/sim';
import type { Rect } from '@open-northland/ui/layout/geometry';
import { ZONE_COLOUR } from '@open-northland/world-view/map-overlays/forbidden-zone';
import { BufferImageSource, type Container, Sprite, Texture } from 'pixi.js';
import type { ShownZone } from '../tool-panel/forbidden-zone-brush.js';

export interface ZoneMaskLayer {
  draw(zone: ShownZone | null): void;
  dispose(): void;
}

const CLOSED_ALPHA = 0.5;

/** The forbidden zone over the minimap while its brush is held: one raster of a pixel a map cell stretched over
 *  `mapRect`, each cell read at its own node. A change of the zone rewrites the cells it reached. Like the fog
 *  mask it ignores the odd rows' half-cell stagger. */
export function createZoneMaskLayer(container: Container, mapRect: Rect): ZoneMaskLayer {
  const sprite = new Sprite();
  sprite.visible = false;
  container.addChild(sprite);
  let texture: Texture | null = null;
  let pixels = new Uint32Array(0);
  let version = 0;
  const channel = (shift: number): number => Math.round(((ZONE_COLOUR >> shift) & 0xff) * CLOSED_ALPHA);
  const [closedPixel = 0] = new Uint32Array(
    Uint8Array.of(channel(16), channel(8), channel(0), Math.round(0xff * CLOSED_ALPHA)).buffer,
  );
  return {
    draw: (zone) => {
      sprite.visible = zone !== null;
      if (zone === null || (texture !== null && version === zone.version)) return;
      const width = zone.wide >> 1;
      const height = zone.high >> 1;
      if (texture === null) {
        pixels = new Uint32Array(width * height);
        texture = new Texture({
          source: new BufferImageSource({
            resource: new Uint8Array(pixels.buffer),
            width,
            height,
            scaleMode: 'nearest',
            alphaMode: 'premultiplied-alpha',
          }),
        });
        sprite.texture = texture;
        sprite.position.set(mapRect.x, mapRect.y);
        sprite.width = mapRect.w;
        sprite.height = mapRect.h;
      }
      version = zone.version;
      let changed = false;
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const { hx, hy } = cellAnchorNode(column, row);
          const pixel = zone.nodes[hy * zone.wide + hx] === 1 ? closedPixel : 0;
          const at = row * width + column;
          if (pixels[at] === pixel) continue;
          pixels[at] = pixel;
          changed = true;
        }
      }
      if (changed) texture.source.update();
    },
    dispose: () => {
      texture?.destroy(true);
    },
  };
}
