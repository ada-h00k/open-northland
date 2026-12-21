import type { ParticleGfx } from '@open-northland/data';
import {
  extractMunitionSprites,
  MUNITION_SPRITES_INI,
  type MunitionSprite,
} from '@open-northland/formats/ini';
import type { SourceRoots } from '../../roots.js';
import { loadIniTable } from './cif-tables.js';

export function loadMunitionSprites(roots: SourceRoots): Promise<MunitionSprite[]> {
  return loadIniTable(roots, MUNITION_SPRITES_INI, extractMunitionSprites, []);
}

/** `particles` with one directional record per pack-drawn missile, after the pack's own so their slots
 *  stand: each heading a valency, holding its spin frames. A munition type the pack's particles already
 *  draw keeps that record. */
export function withMunitionSprites(
  particles: readonly ParticleGfx[],
  sprites: readonly MunitionSprite[],
): ParticleGfx[] {
  const out = [...particles];
  let next = particles.reduce((max, particle) => Math.max(max, particle.index), -1) + 1;
  for (const sprite of sprites) {
    if (out.some((particle) => particle.munitionType === sprite.munitionType)) continue;
    out.push({
      index: next,
      name: sprite.name,
      bmd: sprite.bmd,
      paletteName: sprite.palette,
      frames: Array.from({ length: sprite.frames }, (_, heading) => ({
        valency: heading,
        bobIds: Array.from({ length: sprite.spin }, (_, turn) => heading * sprite.spin + turn),
      })),
      loop: true,
      valencyIsDirection: true,
      munitionType: sprite.munitionType,
      spawnParticle: next,
      source: { file: MUNITION_SPRITES_INI, block: 'munition', layer: 'mod' },
    });
    next++;
  }
  return out;
}
