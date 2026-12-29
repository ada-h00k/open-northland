import { ONE } from '@open-northland/sim';
import { Container, Texture, TextureSource } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type PoolFrame, SpritePool } from '../../../src/gpu/sprite-pool/index.js';
import type { SpriteSheet } from '../../../src/gpu/textures/sprite-sheet.js';
import { TextureCache } from '../../../src/gpu/textures/texture-cache.js';
import { useOpaquePages } from '../../support/canvas.js';
import { entity, snapshotOf } from '../../support/fixtures.js';
import { useHeadlessShaderContext } from '../../support/shader-context.js';

useHeadlessShaderContext();

const BAZAAR = 1;
const PASSER = 2;
const LOOK = 0;
const BODY = 5;
const STALL = 6;
const SETTLER = 7;
const DOOR = 8;
const SIZE = 64;
/** The stall's foot, world px below the house's anchor: a cell row is 38. */
const STALL_ROW = 57;
const COL = 4;
const ROW = 4;

const source = new TextureSource({ width: SIZE, height: SIZE });
const frame = { x: 0, y: 0, width: SIZE, height: SIZE, offsetX: -SIZE / 2, offsetY: -SIZE };
const sheet = {
  source,
  atlas: {
    width: SIZE,
    height: SIZE,
    frames: new Map([BODY, STALL, SETTLER, DOOR].map((bob) => [bob, { ...frame }])),
  },
  bindings: {
    settler: SETTLER,
    building: {
      byLook: [{ level: 0, stages: [{ bodies: [BODY] }] }],
      default: BODY,
      doorByBody: { '5:': DOOR },
      frontsByBody: { '5:': [{ bob: STALL, y: STALL_ROW }] },
    },
    resource: 0,
    stockpile: 0,
  },
  kindLayers: {},
} as unknown as SpriteSheet;

function bazaarAt(row: number, built: number = ONE) {
  return entity(BAZAAR, COL, row, { Building: { look: LOOK, level: 0, built } });
}

/** A pool drawing `entities`, and the painter order of its sprite layer. */
function drawn(...first: ReturnType<typeof entity>[]) {
  const layer = new Container();
  const pool = new SpritePool(layer, new TextureCache(), {
    ...sheet,
    kindLayers: { building: { source, atlas: sheet.atlas } },
  } as unknown as SpriteSheet);
  let tick = 0;
  const draw = (entities: ReturnType<typeof entity>[], over: Partial<PoolFrame> = {}): void => {
    pool.reconcile({
      snapshot: { ...snapshotOf(entities), tick },
      viewport: { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 },
      tick: tick++,
      camera: { offsetX: 0, offsetY: 0 },
      screenW: 800,
      screenH: 600,
      alpha: 1,
      ...over,
    } as PoolFrame);
  };
  draw(first);
  const depths = () => layer.children.map((child) => child.zIndex);
  return { pool, layer, draw, depths };
}

describe('a part standing in front of its house', () => {
  beforeEach(() => useOpaquePages());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hides whoever stands between it and the house, and nobody before it', () => {
    const { pool, layer } = drawn(bazaarAt(ROW), entity(PASSER, COL, ROW + 1, { Settler: {} }));
    const house = pool.depthOf(BAZAAR) ?? Number.NaN;
    const stall = Math.max(...layer.children.map((child) => child.zIndex));
    expect(stall - house).toBe(STALL_ROW);
    expect(pool.depthOf(PASSER)).toBeGreaterThan(house);
    expect(pool.depthOf(PASSER)).toBeLessThan(stall);
    const front = drawn(bazaarAt(ROW), entity(PASSER, COL, ROW + 2, { Settler: {} }));
    expect(front.pool.depthOf(PASSER)).toBeGreaterThan(stall);
  });

  it('comes and goes with its house', () => {
    const { layer, draw } = drawn(bazaarAt(ROW, ONE / 2));
    const site = layer.children.length;
    draw([bazaarAt(ROW)]);
    expect(layer.children.length).toBe(site + 1);
    draw([]);
    expect(layer.children.length).toBe(0);
  });

  it('keeps its own layers in order as the door opens and shuts before them', () => {
    const { layer, draw } = drawn(bazaarAt(ROW));
    const stall = () => [...layer.children].sort((a, b) => b.zIndex - a.zIndex)[0];
    const drawnAt = () =>
      stall()?.children.findIndex((child) => 'texture' in child && child.texture !== Texture.EMPTY);
    expect(drawnAt()).toBe(0);
    draw([bazaarAt(ROW)], { openDoors: new Set([BAZAAR]) });
    expect(drawnAt()).toBe(0);
    draw([bazaarAt(ROW)]);
    expect(drawnAt()).toBe(0);
  });

  it('hides with a house drawn for a portrait alone', () => {
    const { layer, draw } = drawn(bazaarAt(ROW));
    draw([bazaarAt(ROW)], { portraitHouse: BAZAAR, fogVisible: () => false });
    expect(layer.children.map((child) => child.visible)).toEqual([false, false]);
  });

  it('gives way to the see-through body', () => {
    const { layer, draw } = drawn(bazaarAt(ROW));
    draw([bazaarAt(ROW)], { fadeOccluders: true });
    const [body, stall] = [...layer.children].sort((a, b) => a.zIndex - b.zIndex);
    expect(body?.alpha).toBeLessThan(1);
    expect(stall?.alpha).toBe(0);
    draw([bazaarAt(ROW)]);
    expect([body?.alpha, stall?.alpha]).toEqual([1, 1]);
  });
});
