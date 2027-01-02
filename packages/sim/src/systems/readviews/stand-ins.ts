import type { ContentSet } from '@open-northland/data';
import { type ContentIndex, contentIndex } from '../../core/content-index.js';

// A nation that raises a type with `BuildingType.standsInFor` only keeps the types that one names: a map may
// place them for it, but it starts none. Our rule.

function raises(index: ContentIndex, nation: number, typeId: number): boolean {
  return index.tribes.get(nation)?.permissions?.house.includes(typeId) === true;
}

/** The type `nation` raises where a map names `kept`, a type it only keeps; undefined for any other. What a
 *  map grants or bans is not read here. */
export function raisedTypeFor(content: ContentSet, nation: number, kept: number): number | undefined {
  const index = contentIndex(content);
  return index.standIns.get(kept)?.find((raised) => raises(index, nation, raised));
}

/** The type `nation` only keeps whose map lines also speak for `raised`, the one it raises instead; undefined
 *  for any other. */
export function keptTypeFor(content: ContentSet, nation: number, raised: number): number | undefined {
  const index = contentIndex(content);
  const kept = index.buildings.get(raised)?.standsInFor?.[0];
  return kept !== undefined && raises(index, nation, raised) ? kept : undefined;
}

/** Whether a standing house of type `standing` counts where a map counts or looks for `named`: a house of that
 *  very type, or of one that stands in for it. */
export function countsAsType(index: ContentIndex, standing: number, named: number): boolean {
  return standing === named || index.standIns.get(named)?.includes(standing) === true;
}
