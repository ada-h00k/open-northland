import type { DrawItem, ResolvedLayer, SpriteSheet } from '@open-northland/render';
import type { WorldSnapshot } from '@open-northland/sim';
import { afterEach, expect, it, vi } from 'vitest';
import type { FigureFrames } from '../../../../src/hud/figures/figure-frames.js';
import { FigureScene } from '../../../../src/hud/figures/figure-scene.js';
import { NoticeFigures } from '../../../../src/hud/tool-panel/messages/figures.js';

afterEach(() => {
  vi.restoreAllMocks();
});

it("fits a card's ship anew once its own nation's hull replaces the borrowed one", () => {
  const borrowed = 100;
  const own = 50;
  let hull = borrowed;
  vi.spyOn(FigureScene.prototype, 'items').mockReturnValue(
    new Map([[1, { kind: 'vehicle', ref: 1 } as DrawItem]]),
  );
  vi.spyOn(FigureScene.prototype, 'layers').mockImplementation(() => [
    { scale: 1, frame: { offsetX: 0, offsetY: 0, width: hull, height: hull } } as unknown as ResolvedLayer,
  ]);
  const frames = { resolve: vi.fn(), paint: vi.fn() };
  const growth = { revision: 0 };
  const figures = new NoticeFigures({ growth } as unknown as SpriteSheet, frames as unknown as FigureFrames);
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ clearRect: vi.fn() }),
  } as unknown as HTMLCanvasElement;
  // Padded by 5 px a side and 5 + 3 px in height, it leaves the hull 50 x 50 px.
  const box = { width: 60, height: 58, pixelScale: 1 };
  const slots = [{ entity: 1, canvas, visible: box.height }];
  const zoomOnceDrawn = (): unknown => {
    figures.render({} as WorldSnapshot, slots, box, 0, 0, () => {});
    return frames.paint.mock.lastCall?.[3];
  };
  expect(zoomOnceDrawn()).toBe(0.5);

  hull = own;
  growth.revision++;
  expect(zoomOnceDrawn()).toBe(1);
});
