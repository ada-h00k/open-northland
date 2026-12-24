import type { DrawItem, ResolvedLayer, SpriteSheet } from '@open-northland/render';
import type { WorldSnapshot } from '@open-northland/sim';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FigureFrameImage, FigureFrames } from '../../../src/hud/figures/figure-frames.js';
import { FigureScene } from '../../../src/hud/figures/figure-scene.js';
import { type FigureSlot, LiveFigures } from '../../../src/hud/figures/live-figures.js';

const BOX = { width: 10, height: 12, pixelScale: 1 };
const snapshot = {} as WorldSnapshot;

/** Each entity's current animation image; a test changes it to make a new picture. */
const pictures = new Map<number, FigureFrameImage>();
const image = (): FigureFrameImage =>
  ({ image: {} as CanvasImageSource, x: 0, y: 0, width: 1, height: 1 }) as FigureFrameImage;

function slotFor(entity: number) {
  const ctx = { clearRect: vi.fn() };
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const slot: FigureSlot = { entity, canvas, box: BOX, zoom: 1, feetInset: 0 };
  return { slot, ctx };
}

/** A painter over a stub scene, every entity a settler with one layer, and stub frames whose recolours
 *  `refuse` turns away as a passed deadline would. */
function painter() {
  const gone = new Set<number>();
  vi.spyOn(FigureScene.prototype, 'items').mockImplementation(
    (_snap, subjects) =>
      new Map(
        subjects.filter((ref) => !gone.has(ref)).map((ref) => [ref, { kind: 'settler', ref } as DrawItem]),
      ),
  );
  vi.spyOn(FigureScene.prototype, 'layers').mockImplementation((item) => [
    { scale: 1, frame: { ref: item.ref } } as unknown as ResolvedLayer,
  ]);
  const refuse = new Set<number>();
  const resolved: number[] = [];
  const deadlines: number[] = [];
  const frames = {
    resolve: vi.fn(
      (
        _layers: readonly ResolvedLayer[],
        item: DrawItem,
        out: (FigureFrameImage | null)[],
        deadline: number,
      ) => {
        resolved.push(item.ref);
        deadlines.push(deadline);
        if (refuse.has(item.ref)) return false;
        out.length = 0;
        out.push(pictures.get(item.ref) ?? null);
        return true;
      },
    ),
    paint: vi.fn(),
  };
  const figures = new LiveFigures(undefined, frames as unknown as FigureFrames);
  return { figures, frames, refuse, resolved, gone, deadlines };
}

afterEach(() => {
  vi.restoreAllMocks();
  pictures.clear();
});

describe('live figures', () => {
  it('keeps the last picture when the new one has to wait, and leaves a first one empty', () => {
    const { figures, frames, refuse } = painter();
    const drawnBefore = slotFor(1);
    const fresh = slotFor(2);
    pictures.set(1, image());
    figures.paint(snapshot, [drawnBefore.slot], 0, 0);
    drawnBefore.ctx.clearRect.mockClear();

    refuse.add(1).add(2);
    pictures.set(1, image());
    expect([...figures.paint(snapshot, [drawnBefore.slot, fresh.slot], 0, 0)]).toEqual([1]);
    expect(frames.paint).toHaveBeenCalledTimes(1);
    expect(drawnBefore.ctx.clearRect).not.toHaveBeenCalled();
  });

  it('clears a canvas whose unit the scene stopped drawing, and draws it again on return', () => {
    const { figures, frames, gone } = painter();
    const { slot, ctx } = slotFor(1);
    pictures.set(1, image());
    figures.paint(snapshot, [slot], 0, 0);

    gone.add(1);
    ctx.clearRect.mockClear();
    expect([...figures.paint(snapshot, [slot], 0, 0)]).toEqual([]);
    expect(ctx.clearRect).toHaveBeenCalled();

    gone.clear();
    expect([...figures.paint(snapshot, [slot], 0, 0)]).toEqual([1]);
    expect(frames.paint).toHaveBeenCalledTimes(2);
  });

  it('gives a first picture a longer recolour allowance than a redraw', () => {
    const { figures, deadlines } = painter();
    const { slot } = slotFor(1);
    pictures.set(1, image());
    figures.paint(snapshot, [slot], 0, 0);
    figures.paint(snapshot, [slot], 0, 0);
    const [first = 0, redraw = 0] = deadlines;
    expect(first).toBeGreaterThan(redraw);
  });

  it("fits a ship anew once its own nation's hull replaces the borrowed one", () => {
    const { frames } = painter();
    const borrowed = 100;
    const own = 50;
    let hull = borrowed;
    vi.spyOn(FigureScene.prototype, 'items').mockReturnValue(
      new Map([[1, { kind: 'vehicle', ref: 1 } as DrawItem]]),
    );
    vi.spyOn(FigureScene.prototype, 'layers').mockImplementation(() => [
      { scale: 1, frame: { offsetX: 0, offsetY: 0, width: hull, height: hull } } as unknown as ResolvedLayer,
    ]);
    const growth = { revision: 0 };
    const figures = new LiveFigures({ growth } as unknown as SpriteSheet, frames as unknown as FigureFrames);
    // Padded by 5 px a side and 5 + 3 px in height, it leaves the hull 50 x 50 px.
    const slot = { ...slotFor(1).slot, box: { width: 60, height: 58, pixelScale: 1 } };
    const zoomOf = (): unknown => frames.paint.mock.lastCall?.[3];
    pictures.set(1, image());
    figures.paint(snapshot, [slot], 0, 0);
    expect(zoomOf()).toBe(0.5);

    hull = own;
    growth.revision++;
    pictures.set(1, image());
    figures.paint(snapshot, [slot], 0, 0);
    expect(zoomOf()).toBe(1);
  });
});
