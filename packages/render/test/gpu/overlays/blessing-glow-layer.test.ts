import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { Viewport } from '../../../src/data/projection/index.js';
import { BLESSING_GLOW_TICKS, BlessingGlowLayer } from '../../../src/gpu/overlays/blessing-glow-layer.js';
import { drawnGeometry } from '../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const PRIEST = 1;
const NEAR = 2;
const FAR = 3;
const TICK = 100;
const PLACES = new Map([
  [PRIEST, { x: 0, y: 0 }],
  [NEAR, { x: 5, y: 0 }],
  [FAR, { x: 150, y: 0 }],
]);

const blessed = (entity: number): SimEvent => ({
  kind: 'blessed',
  entity: entity as never,
  priest: PRIEST as never,
});
const drawn = drawnGeometry({ anchorOf: (id) => PLACES.get(id), depthOf: () => 0 });

describe('blessing glow', () => {
  it('runs one ring out from the priest and lights each person as it reaches him, then clears', () => {
    const sprites = new Container();
    const layer = new BlessingGlowLayer(sprites);
    layer.ingest([blessed(NEAR), blessed(FAR)], TICK);
    const draw = (age: number) => layer.draw({ drawn, viewport: VIEW_ALL, renderTime: TICK + age });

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
});
