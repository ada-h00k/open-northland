import type { Rect } from '@open-northland/ui/layout/geometry';
import { ZONE_COLOUR } from '@open-northland/world-view/map-overlays/forbidden-zone';
import { BufferImageSource, type Container, Sprite, Texture } from 'pixi.js';
import type { ShownZone } from '../tool-panel/forbidden-zone-brush.js';

export interface ZoneMaskLayer {
  draw(zone: ShownZone | null): void;
  dispose(): void;
}

const CLOSED_ALPHA = 0.5;

/** The forbidden zone over the minimap while its brush is held: one cell-resolution raster stretched over
 *  `mapRect`, rewritten when the zone moves. Like the fog mask it ignores the odd rows' half-cell stagger. */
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
      if (texture === null) {
        pixels = new Uint8Array(zone.wide * zone.high * 4);
        texture = new Texture({
          source: new BufferImageSource({
            resource: pixels,
            width: zone.wide,
            height: zone.high,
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
      for (let cell = 0; cell < zone.cells.length; cell++)
        if (zone.cells[cell] === 1) pixels.set(pixel, cell * 4);
      texture.source.update();
    },
    dispose: () => {
      texture?.destroy(true);
    },
  };
}
