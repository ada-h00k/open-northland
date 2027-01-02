import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { Viewport } from '../../../../src/data/projection/index.js';
import { MendingGlowLayer } from '../../../../src/gpu/overlays/body-effects/mending-glow-layer.js';
import { drawnGeometry, snapshotOf } from '../../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const WALKER = 4;
const FEET_Y = 80;
const POOL = 5000;

const body = (hitpoints: number, mending: boolean) => ({
  id: WALKER,
  components: {
    Health: { hitpoints, max: POOL },
    ...(mending ? { Mending: { potion: null, balm: { hitpoints: 100, startedAt: 0, until: 120 } } } : {}),
  },
});

function setup() {
  const world = new Container();
  const layer = new MendingGlowLayer(world);
  const draw = (entity: ReturnType<typeof body>, tick: number) =>
    layer.draw({
      snapshot: snapshotOf([entity], tick),
      walkers: [{ ref: WALKER, marksGround: true }],
      drawn: drawnGeometry({ anchorOf: () => ({ x: 50, y: FEET_Y }), depthOf: () => 500 }),
      viewport: VIEW_ALL,
      renderTime: tick,
    });
  return { world, draw };
}

describe('mending glow', () => {
  it('lies at the feet of a body a balm is healing and goes once it is whole or the balm is spent', () => {
    const { world, draw } = setup();

    draw(body(POOL / 2, true), 1);
    expect(world.children).toHaveLength(1);
    expect(world.children[0]?.y).toBe(FEET_Y);

    draw(body(POOL, true), 2);
    expect(world.children).toHaveLength(0);
    draw(body(POOL / 2, true), 3);
    draw(body(POOL / 2, false), 4);
    expect(world.children).toHaveLength(0);
  });
});
