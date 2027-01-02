import { Container, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { ResolvedLayer } from '../../../../src/gpu/sprite-pool/layers/resolved-layer.js';
import { burnSiteOf } from '../../../../src/gpu/sprite-pool/picking/pick.js';
import type { PooledEntity } from '../../../../src/gpu/sprite-pool/pooled-entity.js';

const FRAME = 3;
const FEET = { x: 500, y: 300 };
const source = new TextureSource({ width: 8, height: 8 });

const layer = (side: number, over: Partial<ResolvedLayer> = {}): ResolvedLayer => ({
  source,
  frame: { x: 0, y: 0, width: side, height: side, offsetX: -side / 2, offsetY: -side },
  scale: 2,
  ...over,
});

function house(slotLayers: readonly ResolvedLayer[], item: { ghost?: true; portraitOnly?: true } = {}) {
  const container = new Container();
  container.position.copyFrom(FEET);
  container.zIndex = FEET.y;
  const bounds = { minX: 400, maxX: 600, minY: 100, maxY: 300 };
  return {
    kind: 'building',
    paletted: false,
    container,
    slotLayers,
    bounds,
    boundsFrame: FRAME,
    lastSeen: FRAME,
    bound: { item },
    motion: { drawX: FEET.x, drawY: FEET.y },
  } as unknown as PooledEntity;
}
const widthOf = (layers: readonly ResolvedLayer[]) => burnSiteOf(house(layers), FRAME)?.picture?.frame.width;

describe('burnSiteOf', () => {
  it('is the body of a drawn building where it stands, without its shadow, overlays and front parts', () => {
    const body = layer(40);
    const shadow = layer(90, { shadow: true });
    const overlay = layer(80, { boundsExempt: true });
    const front = layer(70, { front: { part: 0, row: 4 } });
    const site = burnSiteOf(house([shadow, body, overlay, front]), FRAME);
    expect(site).toMatchObject({ ...FEET, depth: FEET.y });
    expect(site?.picture).toMatchObject({ frame: body.frame, x: FEET.x - 40, y: FEET.y - 80, built: 1 });
  });

  it('is the standing body of an upgrade, however large the next one rising round it', () => {
    expect(widthOf([layer(40), layer(90, { reveal: 0.1 })])).toBe(40);
    expect(widthOf([layer(90, { reveal: 0.1 }), layer(40)])).toBe(40);
  });

  it('is what a plain site has built', () => {
    const site = burnSiteOf(house([layer(30, { reveal: 0.25 }), layer(60, { reveal: 0.25 })]), FRAME);
    expect(site?.picture).toMatchObject({ frame: { width: 60 }, built: 0.25 });
  });

  it('is nothing for a building remembered under the fog, shown in a portrait alone or not drawn', () => {
    expect(burnSiteOf(house([layer(40)], { ghost: true }), FRAME)).toBeUndefined();
    expect(burnSiteOf(house([layer(40)], { portraitOnly: true }), FRAME)).toBeUndefined();
    expect(burnSiteOf(house([layer(40)]), FRAME + 1)).toBeUndefined();
  });
});
