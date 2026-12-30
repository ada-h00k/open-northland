import type { BuildingType, ContentSet } from '@open-northland/data';
import { startableLooks } from '../../core/content-index/looks.js';
import { buildingLevelOf, type ContentIndex, contentIndex } from '../../core/content-index.js';
import { isTowerType } from './buildings.js';
import type { StandingHouseFields } from './house.js';

/**
 * Whether `nation` only keeps the houses of `typeId` it is given: its technology table names the type and its
 * `allowhouse` lines leave it out. Our rule, for a nation whose original house gave way to another. What a
 * map grants or bans is not read here.
 */
export function keepsHouseType(content: ContentSet, nation: number, typeId: number): boolean {
  const definition = contentIndex(content).tribes.get(nation);
  return (
    definition?.permissions?.house.includes(typeId) === false &&
    definition.technology?.houses.some((row) => row.house === typeId) === true
  );
}

/** A nation's defence towers, the lowest first. */
interface NationTowers {
  /** The ones it raises itself. */
  readonly raised: readonly BuildingType[];
  /** The ones it only keeps ({@link keepsHouseType}). */
  readonly kept: readonly BuildingType[];
}

const towersByNation = new WeakMap<ContentIndex, Map<number, NationTowers>>();

function towersOf(content: ContentSet, nation: number): NationTowers {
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
    const all = [...index.buildings.values()]
      .filter(isTowerType)
      .sort((a, b) => level(a) - level(b) || a.typeId - b.typeId);
    towers = {
      raised: all.filter(
        ({ typeId }) =>
          (houses?.includes(typeId) ?? true) && startableLooks(index.looks, nation, typeId).length > 0,
      ),
      kept: all.filter(({ typeId }) => keepsHouseType(content, nation, typeId)),
    };
    byNation.set(nation, towers);
  }
  return towers;
}

/** The defence towers `nation` raises itself, lowest first: the tower types its `allowhouse` lines admit and
 *  it has a look to start as. What a map or a script grants or bans one seat is not read here. One shared
 *  list per nation. */
export function nationTowers(content: ContentSet, nation: number): readonly BuildingType[] {
  return towersOf(content, nation).raised;
}

/** The lowest tower `nation` only keeps, whose map lines also speak for `typeId`, a tower it raises in that
 *  one's place; undefined for any other type or nation. */
export function towerInPlaceOf(content: ContentSet, nation: number, typeId: number): number | undefined {
  const { raised, kept } = towersOf(content, nation);
  return raised.some((type) => type.typeId === typeId) ? kept[0]?.typeId : undefined;
}

/** The level under `typeId` where `nation` alone has a look of `typeId` and others have one of the level under it:
 *  a map written for the shared levels bans the nation's own one with the level it rises from. Undefined for any
 *  other type or nation. */
export function levelUnderOwn(content: ContentSet, nation: number, typeId: number): number | undefined {
  const index = contentIndex(content);
  const below = index.buildingLevelBelow.get(typeId);
  if (below === undefined) return undefined;
  let own = false;
  let shared = false;
  for (const look of index.looks.byId) {
    if (look.typeId === below && look.nation !== nation) shared = true;
    if (look.typeId !== typeId) continue;
    if (look.nation !== nation) return undefined;
    own = true;
  }
  return own && shared ? below : undefined;
}

/** The lowest tower `nation` raises where a map names `typeId`, a tower it only keeps; undefined for any other
 *  type or nation. */
export function towerInsteadOf(content: ContentSet, nation: number, typeId: number): number | undefined {
  const { raised, kept } = towersOf(content, nation);
  return kept.some((type) => type.typeId === typeId) ? raised[0]?.typeId : undefined;
}

/** Whether a standing house counts where a map names a house type. */
export type HouseTypeTest = (house: StandingHouseFields) => boolean;

const testsByContent = new WeakMap<ContentIndex, Map<number, HouseTypeTest>>();

/**
 * The test of a standing house for the type `typeId` a map counts or looks for: the houses of that very type,
 * and where it is a tower their nation only keeps, the towers that nation raises. So a goal written for the
 * original towers can be met by a nation that raises another. One shared test per type.
 */
export function houseTypeTest(content: ContentSet, typeId: number): HouseTypeTest {
  const index = contentIndex(content);
  let tests = testsByContent.get(index);
  if (tests === undefined) {
    tests = new Map();
    testsByContent.set(index, tests);
  }
  let test = tests.get(typeId);
  if (test === undefined) {
    const standIns = new Set<number>();
    for (const { id, nation, typeId: standing } of index.looks.byId) {
      if (nation === undefined) continue;
      const { raised, kept } = towersOf(content, nation);
      if (kept.some((type) => type.typeId === typeId) && raised.some((type) => type.typeId === standing))
        standIns.add(id);
    }
    test =
      standIns.size === 0
        ? (house) => house.buildingType === typeId
        : (house) => house.buildingType === typeId || standIns.has(house.look);
    tests.set(typeId, test);
  }
  return test;
}
