import type { SimEvent } from '@open-northland/sim';
import { Container, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { BLUR_COPIES, DODGE_BLUR_TICKS } from '../../../../src/data/effects/dodge-blur.js';
import type { Viewport } from '../../../../src/data/projection/index.js';
import { DodgeBlurLayer } from '../../../../src/gpu/overlays/body-effects/dodge-blur-layer.js';
import { PalettedQuad } from '../../../../src/gpu/paletted-sprite/index.js';
import { SelectionSprite } from '../../../../src/gpu/selection/sprite-effect.js';
import { drawnGeometry } from '../../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const DODGER = 7;
const DODGE_TICK = 100;
const OPEN_TICK = DODGE_TICK + DODGE_BLUR_TICKS / 3;
const DEPTH = 500;
const LUT_ROW = 12;

const missed = (dodgedBy?: number): SimEvent => ({
  kind: 'projectileMissed',
  projectile: 1 as never,
  shooter: 2 as never,
  munitionType: 1,
  missSounds: {},
  at: { hx: 0, hy: 0 },
  ...(dodgedBy !== undefined ? { dodgedBy: dodgedBy as never } : {}),
});

function bodyOf(...layers: SelectionSprite[]) {
  for (const layer of layers) layer.texture = Texture.WHITE;
  return layers;
}

function layerOf() {
  const world = new Container();
  const layer = new DodgeBlurLayer(world);
  const draw = (renderTime: number, body: readonly SelectionSprite[], shown = true) =>
    layer.draw({
      drawn: drawnGeometry({
        anchorOf: () => ({ x: 50, y: 80 }),
        depthOf: () => DEPTH,
        bodyOf: () => body,
      }),
      viewport: VIEW_ALL,
      renderTime,
      shown,
    });
  const copies = () => world.children.flatMap((side) => side.children);
  return { world, layer, draw, copies };
}

describe('dodge blur layer', () => {
  it('repeats the body of the one who dodged behind and over it, then retires the copies', () => {
    const { world, layer, draw, copies } = layerOf();
    const torso = new PalettedQuad();
    torso.lutRow = LUT_ROW;
    torso.position.set(-4, -30);
    const body = bodyOf(torso, new PalettedQuad());
    layer.ingest([missed(DODGER)], DODGE_TICK);

    draw(OPEN_TICK, body);
    expect(copies()).toHaveLength(BLUR_COPIES.length);
    expect(world.children[0]?.zIndex).toBeLessThan(DEPTH);
    expect(world.children[1]?.zIndex).toBeGreaterThan(DEPTH);
    for (const copy of copies()) {
      expect(copy.children).toHaveLength(body.length);
      expect(copy.children[0]).toMatchObject({ lutRow: LUT_ROW, x: -4, y: -30, texture: Texture.WHITE });
    }

    draw(DODGE_TICK + DODGE_BLUR_TICKS, body);
    expect(world.children).toHaveLength(0);
  });

  it('follows a body that draws fewer layers or layers of another class', () => {
    const { layer, draw, copies } = layerOf();
    layer.ingest([missed(DODGER)], DODGE_TICK);
    draw(OPEN_TICK, bodyOf(new PalettedQuad(), new PalettedQuad()));
    draw(OPEN_TICK, bodyOf(new SelectionSprite()));
    for (const copy of copies()) {
      expect(copy.children).toHaveLength(1);
      expect(copy.children[0]).not.toBeInstanceOf(PalettedQuad);
    }
  });

  it('shows nothing for an arrow nobody dodged, nor in a view too far out', () => {
    const { world, layer, draw } = layerOf();
    layer.ingest([missed()], DODGE_TICK);
    draw(OPEN_TICK, bodyOf(new PalettedQuad()));
    expect(world.children).toHaveLength(0);

    layer.ingest([missed(DODGER)], DODGE_TICK);
    draw(OPEN_TICK, bodyOf(new PalettedQuad()), false);
    expect(world.children).toHaveLength(0);
  });
});
