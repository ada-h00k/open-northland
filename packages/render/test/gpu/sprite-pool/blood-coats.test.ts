import { Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { PalettedQuad } from '../../../src/gpu/paletted-sprite/index.js';
import { SelectionSprite } from '../../../src/gpu/selection/sprite-effect.js';
import { coatBody } from '../../../src/gpu/sprite-pool/blood-coats.js';
import type { ResolvedLayer } from '../../../src/gpu/sprite-pool/layers/resolved-layer.js';
import type { PooledEntity } from '../../../src/gpu/sprite-pool/pooled-entity.js';

const COATS = 37;
const PLAIN = 0xffffff;
const POISON = 0xa0ff80;
const BLOOD = 0.5;
const BODY = {} as ResolvedLayer;
const HEAD = { head: true } as ResolvedLayer;

function paletted(headSlots: number): { pe: PooledEntity; sprites: PalettedQuad[] } {
  const sprites = [new PalettedQuad(), new PalettedQuad()];
  return { pe: { paletted: true, sprites, headSlots } as unknown as PooledEntity, sprites };
}

function plain(slotLayers: ResolvedLayer[]): { pe: PooledEntity; sprites: SelectionSprite[] } {
  const sprites = slotLayers.map(() => new SelectionSprite(Texture.WHITE));
  const pickExempt = slotLayers.map(() => false);
  return { pe: { paletted: false, sprites, pickExempt, slotLayers } as unknown as PooledEntity, sprites };
}

describe('coatBody', () => {
  it("lays poison on a person's head alone, its coats and blood on every layer", () => {
    for (const { pe, sprites } of [paletted(0b10), plain([BODY, HEAD])]) {
      coatBody(pe, BLOOD, COATS, POISON, PLAIN);
      expect(sprites.map((s) => s.tint)).toEqual([PLAIN, POISON]);
      expect(sprites.map((s) => s.coatEffect)).toEqual([COATS, COATS]);
      expect(sprites.map((s) => s.bloodEffect)).toEqual([BLOOD, BLOOD]);
    }
  });

  it('lays poison on the whole of a body drawn without a head layer', () => {
    for (const { pe, sprites } of [paletted(0), plain([BODY, BODY])]) {
      coatBody(pe, 0, COATS, POISON, PLAIN);
      expect(sprites.map((s) => s.tint)).toEqual([POISON, POISON]);
    }
  });

  it('takes the green off again once the poison is gone', () => {
    const { pe, sprites } = paletted(0b10);
    coatBody(pe, 0, 0, POISON, PLAIN);
    coatBody(pe, 0, 0, PLAIN, PLAIN);
    expect(sprites.map((s) => s.tint)).toEqual([PLAIN, PLAIN]);
  });

  it('keeps poison off a shadow the picker skips and off a glow', () => {
    const { pe, sprites } = plain([BODY, BODY]);
    (pe as { pickExempt: boolean[] }).pickExempt[0] = true;
    coatBody(pe, 0, COATS, POISON, PLAIN);
    expect(sprites.map((s) => s.tint)).toEqual([PLAIN, POISON]);
    const glowing = paletted(0);
    const [glow] = glowing.sprites;
    if (glow !== undefined) glow.glow = true;
    coatBody(glowing.pe, 0, 0, POISON, PLAIN);
    expect(glowing.sprites.map((s) => s.tint)).toEqual([PLAIN, POISON]);
  });
});
