import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import { expect, it } from 'vitest';
import type { Viewport } from '../../../src/data/projection/index.js';
import { TaxGlintLayer } from '../../../src/gpu/overlays/tax-glint-layer.js';
import { drawnGeometry } from '../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const TICK = 100;
const SPENT = 1000;
const HOME = 1;
/** A home seen before and since lost in the fog: the pool answers neither its bounds nor its depth. */
const REMEMBERED_HOME = 2;
const HOME_LEFT = 40;
const HOME_RIGHT = 120;
const ROOF_TOP = -60;

function setup() {
  const sprites = new Container();
  const layer = new TaxGlintLayer(sprites);
  layer.ingest(
    [HOME, REMEMBERED_HOME].map((home) => ({ kind: 'homeTaxPaid', home }) as unknown as SimEvent),
    TICK,
  );
  const draw = (tick: number, { shown = true, seen = true } = {}) =>
    layer.draw({
      drawn: drawnGeometry({
        boundsOf: (id) =>
          seen && id === HOME ? { minX: HOME_LEFT, maxX: HOME_RIGHT, minY: ROOF_TOP, maxY: 0 } : undefined,
        depthOf: (id) => (seen && id === HOME ? 0 : undefined),
      }),
      viewport: VIEW_ALL,
      renderTime: tick,
      shown,
    });
  return { sprites, draw };
}

it('glints over the roof of the seen home that paid its tax, then clears', () => {
  const { sprites, draw } = setup();
  draw(TICK + 10);
  expect(sprites.children.map(({ x, y }) => ({ x, y }))).toEqual([
    { x: (HOME_LEFT + HOME_RIGHT) / 2, y: ROOF_TOP },
  ]);
  expect(sprites.children[0]?.children.some((twinkle) => twinkle.alpha > 0)).toBe(true);
  draw(SPENT);
  expect(sprites.children).toHaveLength(0);
});

it('goes out when the fog takes the home or the view is too far out to read it', () => {
  const { sprites, draw } = setup();
  draw(TICK + 10);
  draw(TICK + 11, { seen: false });
  expect(sprites.children).toHaveLength(0);
  draw(TICK + 12);
  expect(sprites.children).toHaveLength(1);
  draw(TICK + 13, { shown: false });
  expect(sprites.children).toHaveLength(0);
});
