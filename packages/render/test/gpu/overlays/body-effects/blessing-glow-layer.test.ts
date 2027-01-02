import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { Viewport } from '../../../../src/data/projection/index.js';
import {
  BLESSING_GLOW_TICKS,
  BlessingGlowLayer,
} from '../../../../src/gpu/overlays/body-effects/blessing-glow-layer.js';
import { drawnGeometry } from '../../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const PRIEST = 1;
const NEAR = 2;
const FAR = 3;
const OTHER_PRIEST = 4;
/** A light past its first ticks. */
const LIT = 0.2;
const TICK = 100;
const PLACES = new Map([
  [PRIEST, { x: 0, y: 0 }],
  [NEAR, { x: 5, y: 0 }],
  [FAR, { x: 150, y: 0 }],
  [OTHER_PRIEST, { x: 40, y: 0 }],
]);

const blessed = (entity: number, priest = PRIEST): SimEvent => ({
  kind: 'blessed',
  entity: entity as never,
  priest: priest as never,
  radius: 10,
});
const drawn = drawnGeometry({ anchorOf: (id) => PLACES.get(id), depthOf: () => 0 });

describe('blessing glow', () => {
  it('runs one ring out from the priest and lights each person as it reaches him, then clears', () => {
    const sprites = new Container();
    const layer = new BlessingGlowLayer(sprites);
    layer.ingest([blessed(NEAR), blessed(FAR)], TICK);
    const draw = (age: number) =>
      layer.draw({ drawn, viewport: VIEW_ALL, renderTime: TICK + age, lights: true });

    draw(2);
    expect(layer.container.children).toHaveLength(1);
    expect(sprites.children.map((light) => light.x)).toEqual([PLACES.get(NEAR)?.x]);
    const early = layer.container.children[0]?.scale.x ?? 0;

    draw(14);
    expect(sprites.children).toHaveLength(2);
    expect(layer.container.children[0]?.scale.x).toBeGreaterThan(early);

    draw(BLESSING_GLOW_TICKS);
    expect(layer.container.children).toHaveLength(0);
    expect(sprites.children).toHaveLength(0);
  });

  it("keeps a person's light through a second priest's ring", () => {
    const sprites = new Container();
    const layer = new BlessingGlowLayer(sprites);
    layer.ingest([blessed(NEAR)], TICK);
    layer.ingest([blessed(NEAR, OTHER_PRIEST)], TICK + 6);
    layer.draw({ drawn, viewport: VIEW_ALL, renderTime: TICK + 7, lights: true });
    // The second ring, one tick old, would have started his light anew and dark.
    expect(sprites.children).toHaveLength(1);
    expect(sprites.children[0]?.children[0]?.alpha).toBeGreaterThan(LIT);
  });

  it('draws the ring alone far out', () => {
    const sprites = new Container();
    const layer = new BlessingGlowLayer(sprites);
    layer.ingest([blessed(NEAR)], TICK);
    layer.draw({ drawn, viewport: VIEW_ALL, renderTime: TICK + 6, lights: false });
    expect(layer.container.children).toHaveLength(1);
    expect(sprites.children).toHaveLength(0);
  });
});
