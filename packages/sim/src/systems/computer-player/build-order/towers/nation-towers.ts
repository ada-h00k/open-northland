import type { BuildingType, ContentSet } from '@open-northland/data';
import { buildingTypeByContentId } from '../../../ai-shared/content-lookup.js';
import { nationTowers } from '../../../readviews/index.js';

/** The tower `nation` raises where a build order names the tower `id`: that one, or the lowest of its own for
 *  a nation that raises others. Undefined for content without the type. */
export function towerForOrder(
  content: ContentSet,
  nation: number | undefined,
  id: string,
): BuildingType | undefined {
  const named = buildingTypeByContentId(content, id);
  if (named === undefined || nation === undefined) return named;
  const towers = nationTowers(content, nation);
  return towers.length === 0 || towers.includes(named) ? named : towers[0];
}
