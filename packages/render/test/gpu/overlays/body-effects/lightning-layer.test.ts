import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { BOLT_TICKS, SHOCK_ARCS, SPARK_TICKS } from '../../../../src/data/effects/shock.js';
import {
  halfCellToScreenX,
  halfCellToScreenY,
  type Viewport,
} from '../../../../src/data/projection/index.js';
import { makeElevationField } from '../../../../src/data/terrain/index.js';
import { LightningLayer } from '../../../../src/gpu/overlays/body-effects/lightning-layer.js';
import { TextureCache } from '../../../../src/gpu/textures/texture-cache.js';
import { drawnGeometry, snapshotOf } from '../../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const TICK = 100;
/** The bolt and the light it throws on the ground. */
const BOLT_SPRITES = 2;
/** The arcs over a body and the skeleton under them. */
const BODY_SPRITES = SHOCK_ARCS + 1;
const [HELD, KILLED, STRUCK] = [1, 2, 3];
const NODE = { hx: 20, hy: 10 };
const FEET = { x: 500, y: 300 };

const boltOn = (target: number) => ({ kind: 'lightningStruck', target, at: NODE }) as unknown as SimEvent;
const sparkOn = (target: number) =>
  ({ kind: 'combatHit', target, charged: true, at: NODE }) as unknown as SimEvent;

function setup(events: readonly SimEvent[]) {
  const sprites = new Container();
  const layer = new LightningLayer(sprites, new TextureCache());
  layer.ingest(events, TICK);
  const draw = (tick: number, { held = false, fogged = false } = {}) =>
    layer.draw({
      snapshot: snapshotOf(
        held
          ? [{ id: HELD, components: { Person: {}, CurrentAtomic: { effect: { kind: 'shocked' } } } }]
          : [],
        tick,
      ),
      walkers: held ? [{ ref: HELD, marksGround: true }] : [],
      drawn: drawnGeometry({
        anchorOf: (id) => (id === KILLED ? undefined : FEET),
        depthOf: (id) => (id === KILLED ? undefined : 0),
      }),
      elevation: makeElevationField(undefined, 0, 0),
      viewport: VIEW_ALL,
      fogVisible: () => !fogged,
      arcs: true,
      renderTime: tick,
    });
  return { sprites, draw };
}

describe('lightning', () => {
  it('brings a bolt down on its target and frees it once it has flashed', () => {
    const { sprites, draw } = setup([boltOn(STRUCK)]);
    draw(TICK);
    expect(sprites.children).toHaveLength(BOLT_SPRITES);
    expect(sprites.children[0]?.position).toMatchObject(FEET);
    draw(TICK + BOLT_TICKS);
    expect(sprites.children).toHaveLength(0);
  });

  it('stands a bolt on its node when it killed its target', () => {
    const { sprites, draw } = setup([boltOn(KILLED)]);
    draw(TICK);
    expect(sprites.children[0]?.position).toMatchObject({
      x: halfCellToScreenX(NODE.hx, NODE.hy),
      y: halfCellToScreenY(NODE.hy),
    });
  });

  it('sparks on a struck body, and frees the arcs when the spark is over', () => {
    const { sprites, draw } = setup([sparkOn(STRUCK)]);
    draw(TICK);
    expect(sprites.children).toHaveLength(BODY_SPRITES);
    draw(TICK + SPARK_TICKS);
    expect(sprites.children).toHaveLength(0);
  });

  it('shows neither a bolt nor a spark in the fog', () => {
    const { sprites, draw } = setup([boltOn(STRUCK), sparkOn(STRUCK)]);
    draw(TICK);
    expect(sprites.children).toHaveLength(BOLT_SPRITES + BODY_SPRITES);
    draw(TICK, { fogged: true });
    expect(sprites.children).toHaveLength(0);
  });

  it('runs arcs over a body lightning holds until it lets go', () => {
    const { sprites, draw } = setup([]);
    draw(TICK, { held: true });
    expect(sprites.children).toHaveLength(BODY_SPRITES);
    draw(TICK + 1);
    expect(sprites.children).toHaveLength(0);
  });
});
