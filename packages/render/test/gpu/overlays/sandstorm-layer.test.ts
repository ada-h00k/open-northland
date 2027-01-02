import { type Mesh, type Shader, TextureSource } from 'pixi.js';
import { expect, it } from 'vitest';
import type { Viewport } from '../../../src/data/projection/index.js';
import { makeElevationField } from '../../../src/data/terrain/index.js';
import type { FogWashMask } from '../../../src/gpu/overlays/fog-layer.js';
import { SandstormLayer } from '../../../src/gpu/overlays/sandstorm-layer.js';
import { snapshotOf } from '../../support/fixtures.js';
import { useHeadlessShaderContext } from '../../support/shader-context.js';

useHeadlessShaderContext();

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const ELSEWHERE: Viewport = { minX: -1e6, maxX: -9e5, minY: -1e6, maxY: -9e5 };
const TICK = 100;
const STORM_ID = 7;
const NODE = 60;
const STORM = {
  fromHx: NODE,
  fromHy: NODE,
  toHx: NODE,
  toHy: NODE,
  legFrom: 0,
  legUntil: 1000,
  radius: 30,
  coreRadius: 20,
  startedAt: 0,
  fullAt: 50,
  until: 1000,
};

function setup() {
  const layer = new SandstormLayer();
  const draw = (blowing: boolean, viewport = VIEW_ALL) =>
    layer.draw({
      snapshot: snapshotOf(blowing ? [{ id: STORM_ID, components: { Sandstorm: STORM } }] : [], TICK),
      elevation: makeElevationField(undefined, 0, 0),
      viewport,
      renderTime: TICK,
      weatherStorms: [],
    });
  const quads = () => [...layer.ground.children, ...layer.air.children] as Mesh<never, Shader>[];
  return { layer, draw, quads };
}

it('lays a storm in view on the ground and in the air, and frees both when it ends', () => {
  const { layer, draw, quads } = setup();
  draw(true);
  expect([layer.ground.children.length, layer.air.children.length]).toEqual([1, 1]);
  const drawn = quads();
  expect(drawn.every((quad) => quad.visible && quad.alpha > 0)).toBe(true);
  draw(true, ELSEWHERE);
  expect(quads().every((quad) => !quad.visible)).toBe(true);
  draw(false);
  expect(quads()).toHaveLength(0);
  expect(drawn.every((quad) => quad.destroyed)).toBe(true);
});

it('keeps its sand off the fog drawn now, also when the fog comes on over a standing storm', () => {
  const { layer, draw, quads } = setup();
  const fog = new TextureSource({ width: 4, height: 4 });
  const mask = { source: null, originX: 0, originY: 0, bandW: 4, bandH: 4, texW: 4, texH: 4 };
  let source: TextureSource | null = null;
  layer.watchFog({
    ...mask,
    get source() {
      return source;
    },
  } as FogWashMask);
  draw(true);
  const fogsOf = () => quads().map((quad) => quad.shader?.resources.uReachFog);
  expect(fogsOf()).not.toContain(fog);
  source = fog;
  draw(true);
  expect(fogsOf()).toEqual([fog, fog]);
});
