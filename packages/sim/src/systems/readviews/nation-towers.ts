import type { BuildingType, ContentSet } from '@open-northland/data';
import { startableLooks } from '../../core/content-index/looks.js';
import { buildingLevelOf, type ContentIndex, contentIndex } from '../../core/content-index.js';
import { isTowerType } from './buildings.js';

const towersByNation = new WeakMap<ContentIndex, Map<number, readonly BuildingType[]>>();

/** The defence towers `nation` raises itself, lowest first: the tower types its `allowhouse` lines admit and
 *  it has a look to start as. What a map or a script grants or bans one seat is not read here. One shared
 *  list per nation. */
export function nationTowers(content: ContentSet, nation: number): readonly BuildingType[] {
  const index = contentIndex(content);
  let byNation = towersByNation.get(index);
  if (byNation === undefined) {
    byNation = new Map();
    towersByNation.set(index, byNation);
  }
  let towers = byNation.get(nation);
  if (towers === undefined) {
    const houses = index.tribes.get(nation)?.permissions?.house;
    const level = (type: BuildingType): number => buildingLevelOf(index, type.typeId);
    towers = [...index.buildings.values()]
      .filter(
        (type) =>
          isTowerType(type) &&
          (houses?.includes(type.typeId) ?? true) &&
          startableLooks(index.looks, nation, type.typeId).length > 0,
      )
      .sort((a, b) => level(a) - level(b) || a.typeId - b.typeId);
    byNation.set(nation, towers);
  }
  return towers;
}

/** Whether `typeId` is a level `nation` alone has a look of, above one others have too (`below`): a map written
 *  for the shared levels bans the nation's own one with the level it rises from. */
export function isOwnLevelAbove(content: ContentSet, nation: number, typeId: number, below: number): boolean {
  let own = false;
  let shared = false;
  for (const look of contentIndex(content).looks.byId) {
    if (look.typeId === below && look.nation !== nation) shared = true;
    if (look.typeId !== typeId) continue;
    if (look.nation !== nation) return false;
    own = true;
  }
  return own && shared;
}
