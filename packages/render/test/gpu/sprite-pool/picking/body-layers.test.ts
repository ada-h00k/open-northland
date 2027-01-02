import { Container, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { Viewport } from '../../../../src/data/projection/index.js';
import type { ElevationField } from '../../../../src/data/terrain/index.js';
import { PalettedQuad } from '../../../../src/gpu/paletted-sprite/index.js';
import { type PoolFrame, SpritePool } from '../../../../src/gpu/sprite-pool/index.js';
import { bodyLayersOf } from '../../../../src/gpu/sprite-pool/picking/pick.js';
import { createPooled } from '../../../../src/gpu/sprite-pool/pooled-entity.js';
import { HumanPaletteLut } from '../../../../src/gpu/textures/human-palette-lut.js';
import { TextureCache } from '../../../../src/gpu/textures/texture-cache.js';
import type { SpriteAtlas, SpriteSheet } from '../../../../src/index.js';
import { entity, snapshotOf } from '../../../support/fixtures.js';
import { syntheticHumanLut } from '../../../support/human-palettes.js';

const FLAT: ElevationField = { maxLift: 0, liftAt: () => 0, liftAtNode: () => 0 };
const ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const BODY_BOB = 1;
const SETTLER = 1;
const FRAME = 7;
const indexed = new TextureSource({ width: 64, height: 64 });
const atlas: SpriteAtlas = {
  width: 32,
  height: 32,
  frames: new Map([[BODY_BOB, { x: 0, y: 0, width: 16, height: 32, offsetX: -8, offsetY: -32 }]]),
};
const palette = syntheticHumanLut(new Map(), HumanPaletteLut.rowsFor(1));
const sheet: SpriteSheet = {
  source: indexed,
  atlas: { width: 0, height: 0, frames: new Map() },
  bindings: { settler: BODY_BOB, resource: 1, building: 1 },
  characters: { byJob: {}, default: { body: { source: indexed, atlas }, binding: { idle: BODY_BOB } } },
  palette,
};

function frameOf(extra: Partial<PoolFrame> = {}): PoolFrame {
  const snapshot = snapshotOf([entity(SETTLER, 3, 3, { Settler: { tribe: 0 }, Owner: { player: 0 } })]);
  return {
    snapshot,
    viewport: ALL,
    tick: snapshot.tick,
    camera: { offsetX: 0, offsetY: 0 },
    screenW: 800,
    screenH: 600,
    elevation: FLAT,
    alpha: 1,
    ...extra,
  };
}

describe('the depth of a drawn body', () => {
  it('is none for a man the fog hides, kept for his portrait alone, so no effect shows on him', () => {
    const pool = new SpritePool(new Container(), new TextureCache(), sheet);
    pool.reconcile(frameOf({ portraitRef: SETTLER }));
    expect(pool.depthOf(SETTLER)).toBeDefined();

    pool.reconcile(frameOf({ fogVisible: () => false, portraitRef: SETTLER }));
    expect(pool.anchorOf(SETTLER)).toBeDefined();
    expect(pool.depthOf(SETTLER)).toBeUndefined();
  });
});

describe('the layers of a drawn body', () => {
  it('are those the map draws, and none of a man kept for his portrait alone', () => {
    const pool = new SpritePool(new Container(), new TextureCache(), sheet);
    pool.reconcile(frameOf());
    const body = pool.bodyOf(SETTLER);
    expect(body).toHaveLength(1);
    expect(body?.[0]).toBeInstanceOf(PalettedQuad);

    pool.reconcile(frameOf({ fogVisible: () => false, portraitRef: SETTLER }));
    expect(pool.bodyOf(SETTLER)).toBeUndefined();
  });

  it('leave out a glow, an emptied slot and a body the last frame did not draw', () => {
    const man = createPooled('settler', palette);
    if (!man.paletted) throw new Error('expected a paletted man');
    const [torso, glow, emptied] = [new PalettedQuad(), new PalettedQuad(), new PalettedQuad()];
    for (const quad of [torso, glow, emptied]) quad.texture = Texture.WHITE;
    glow.glow = true;
    emptied.alpha = 0;
    man.sprites.push(torso, glow, emptied);
    man.lastSeen = FRAME;
    expect(bodyLayersOf(man, FRAME, [])).toEqual([torso]);
    expect(bodyLayersOf(man, FRAME + 1, [])).toBeUndefined();
  });
});
