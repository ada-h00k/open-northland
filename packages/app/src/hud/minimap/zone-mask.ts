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
 *  `mapRect`, each cell read at its own node and rewritten when the zone moves. Like the fog mask it ignores the odd rows' half-cell stagger. */
export function createZoneMaskLayer(container: Container, mapRect: Rect): ZoneMaskLayer {
  const sprite = new Sprite();
  sprite.visible = false;
  container.addChild(sprite);
  let texture: Texture | null = null;
  let pixels = new Uint8Array(0);
  let version = 0;
  const channel = (shift: number): number => Math.round(((ZONE_COLOUR >> shift) & 0xff) * CLOSED_ALPHA);
  const pixel = [channel(16), channel(8), channel(0), Math.round(0xff * CLOSED_ALPHA)];
  return {
    draw: (zone) => {
      sprite.visible = zone !== null;
      if (zone === null || (texture !== null && version === zone.version)) return;
      const width = zone.wide >> 1;
      const height = zone.high >> 1;
      if (texture === null) {
        pixels = new Uint8Array(width * height * 4);
        texture = new Texture({
          source: new BufferImageSource({
            resource: pixels,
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
      pixels.fill(0);
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const { hx, hy } = cellAnchorNode(column, row);
          if (zone.nodes[hy * zone.wide + hx] === 1) pixels.set(pixel, (row * width + column) * 4);
        }
      }
      texture.source.update();
    },
    dispose: () => {
      texture?.destroy(true);
    },
  };
}
