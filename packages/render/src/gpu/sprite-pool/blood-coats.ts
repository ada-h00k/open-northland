import { SelectionSprite } from '../selection/sprite-effect.js';
import type { PooledEntity } from './pooled-entity.js';

/**
 * Lay the packed blood and the packed coats (`packedCoats`) over `pe`'s body layers, and tint them
 * `tint` (`poisonedTint`): a body that draws its head apart takes the tint on the head alone, an animal
 * or any other figure without one on the whole body.
 */
export function coatBody(
  pe: PooledEntity,
  blood: number,
  coats: number,
  tint: number,
  plainTint: number,
): void {
  const headed = tint !== plainTint && hasHead(pe);
  for (let i = 0; i < pe.sprites.length; i++) {
    const sprite = pe.sprites[i];
    if (sprite === undefined) continue;
    const excluded = (!pe.paletted && pe.pickExempt[i]) || ('glow' in sprite && sprite.glow === true);
    if (!(sprite instanceof SelectionSprite)) continue;
    sprite.bloodEffect = excluded ? 0 : blood;
    sprite.coatEffect = excluded ? 0 : coats;
    if (excluded) continue;
    const layerTint = headed && !isHead(pe, i) ? plainTint : tint;
    // The tint setter allocates even for an unchanged value.
    if (sprite.tint !== layerTint) sprite.tint = layerTint;
  }
}

function isHead(pe: PooledEntity, slot: number): boolean {
  return pe.paletted ? (pe.headSlots & (1 << slot)) !== 0 : pe.slotLayers[slot]?.head === true;
}

function hasHead(pe: PooledEntity): boolean {
  if (pe.paletted) return pe.headSlots !== 0;
  for (const layer of pe.slotLayers) if (layer.head === true) return true;
  return false;
}

export function clearBloodCoat(pe: PooledEntity): void {
  for (const sprite of pe.sprites) if (sprite instanceof SelectionSprite) sprite.bloodEffect = 0;
}
