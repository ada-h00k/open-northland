import { fx } from '@open-northland/sim';
import { Container, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { tileToScreen, type Viewport } from '../../../../src/data/projection/index.js';
import { GlimpseLayer } from '../../../../src/gpu/overlays/body-effects/glimpse-layer.js';
import type { SpriteSheet } from '../../../../src/index.js';
import { snapshotOf } from '../../../support/fixtures.js';

const MAN = 7;
const BYSTANDER = 8;
const AT = { x: 4, y: 6 };
const STANDING_BOB = 1;
const FLAT = { maxLift: 0, liftAt: () => 0, liftAtNode: () => 0 };
const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const sheet: SpriteSheet = {
  source: new TextureSource({ width: 64, height: 64 }),
  atlas: {
    width: 64,
    height: 64,
    frames: new Map([[STANDING_BOB, { x: 0, y: 0, width: 10, height: 30, offsetX: -5, offsetY: -30 }]]),
  },
  bindings: { settler: STANDING_BOB, resource: 1, building: 1 },
};
const person = (id: number) => ({
  id,
  components: { Settler: {}, Position: { x: fx.fromInt(AT.x), y: fx.fromInt(AT.y) } },
});
const snapshot = snapshotOf([person(MAN), person(BYSTANDER)]);
const frame = { snapshot, elevation: FLAT, viewport: VIEW_ALL, renderTime: 0 };

describe('the light over a man hidden from the viewer', () => {
  it('stands among the sprites at his own depth, and goes once he shows himself', () => {
    const sprites = new Container();
    const layer = new GlimpseLayer(sprites, sheet);
    layer.draw({ ...frame, hidden: new Set([MAN]) });
    expect(sprites.children).toHaveLength(1);
    const [light] = sprites.children;
    layer.draw({ ...frame, hidden: new Set([MAN]), renderTime: 1 });
    expect(sprites.children).toEqual([light]);
    layer.draw({ ...frame, hidden: new Set<number>() });
    expect(sprites.children).toHaveLength(0);
    layer.destroy();
  });

  it('is not drawn out of the view or in the fog', () => {
    const sprites = new Container();
    const layer = new GlimpseLayer(sprites, sheet);
    const feet = tileToScreen(AT.x, AT.y);
    const beyond = { ...VIEW_ALL, minX: feet.x + 1 };
    layer.draw({ ...frame, hidden: new Set([MAN]), viewport: beyond });
    expect(sprites.children).toHaveLength(0);
    layer.draw({ ...frame, hidden: new Set([MAN]), fogVisible: () => false });
    expect(sprites.children).toHaveLength(0);
    layer.destroy();
  });
});
