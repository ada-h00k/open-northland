import { cellAnchorNode } from '@open-northland/sim';
import { Container, Sprite } from 'pixi.js';
import { expect, it } from 'vitest';
import { createZoneMaskLayer } from '../../../src/hud/minimap/zone-mask.js';

const WIDE_CELLS = 6;
const HIGH_CELLS = 4;
const CHANNELS = 4;

it('marks each closed cell, and uploads the raster only when a cell it shows changed', () => {
  const container = new Container();
  const layer = createZoneMaskLayer(container, { x: 0, y: 0, w: 60, h: 40 });
  const sprite = container.children[0];
  if (!(sprite instanceof Sprite)) throw new Error('missing raster');
  const wide = WIDE_CELLS * 2;
  const nodes = new Uint8Array(wide * HIGH_CELLS * 2);
  let version = 0;
  const draw = (): void => layer.draw({ nodes, wide, high: HIGH_CELLS * 2, version: ++version });
  const { hx, hy } = cellAnchorNode(3, 1);
  const closed = hy * wide + hx;
  const markedCells = (): number[] => {
    const pixels: Uint8Array = sprite.texture.source.resource;
    return Array.from({ length: WIDE_CELLS * HIGH_CELLS }, (_, cell) => cell).filter(
      (cell) => pixels[cell * CHANNELS + CHANNELS - 1] !== 0,
    );
  };

  nodes[closed] = 1;
  draw();
  expect(sprite.visible).toBe(true);
  expect(markedCells()).toEqual([WIDE_CELLS + 3]);

  let uploads = 0;
  sprite.texture.source.on('update', () => uploads++);
  // A node no cell is read at.
  nodes[closed + 1] = 1;
  draw();
  expect(uploads).toBe(0);
  nodes[closed] = 0;
  draw();
  expect([uploads, markedCells()]).toEqual([1, []]);

  layer.draw(null);
  expect(sprite.visible).toBe(false);
  layer.dispose();
});
