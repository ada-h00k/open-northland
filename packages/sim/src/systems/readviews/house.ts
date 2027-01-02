import type { ContentSet, GoodQuantity } from '@open-northland/data';
import { Building, UnderConstruction } from '../../components/index.js';
import {
  buildLook,
  type LookEntry,
  lookById,
  startableLooks,
  upgradedLook,
} from '../../core/content-index/looks.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';

/** A house as the identity accessors read it: a {@link Building} component, or a look a placement names.
 *  Every rule that depends on which house a building stands as reads it through this file or
 *  `footprint/geometry.ts`, never through the fields. */
export interface HouseKey {
  /** The house's row in `content.buildingLooks`. */
  readonly look: number;
}

/** The identity fields of a `Building` component: its type and the look it stands as. */
export interface StandingHouseFields extends HouseKey {
  readonly buildingType: number;
}

/** Whether `e` is a house that stands finished: neither still going up nor being upgraded. */
export function isFinishedHouse(world: World, e: Entity): boolean {
  const built = world.tryGet(e, Building)?.built;
  return built !== undefined && built >= ONE && !world.has(e, UnderConstruction);
}

/** The look of no row, which a placement drops. */
export const NO_LOOK = -1;

/** The look of `house`; undefined for one the content has no row for. */
export function houseLookOf(content: ContentSet, house: HouseKey): LookEntry | undefined {
  return lookById(contentIndex(content).looks, house.look);
}

/** The look `tribe` builds `buildingType` as ({@link buildLook}), or {@link NO_LOOK} where it builds none. */
function builtLook(content: ContentSet, buildingType: number, tribe: number): number {
  return buildLook(contentIndex(content).looks, tribe, buildingType)?.id ?? NO_LOOK;
}

/** The look a `placeBuilding` command names its house by: `buildingType` as `tribe` builds it. */
export function placingHouse(content: ContentSet, buildingType: number, tribe: number): HouseKey {
  return { look: builtLook(content, buildingType, tribe) };
}

/** The identity fields of a `Building` component an authored setup stands directly, named as
 *  {@link placingHouse} names them. */
export function standingHouse(content: ContentSet, buildingType: number, tribe: number): StandingHouseFields {
  return { buildingType, look: builtLook(content, buildingType, tribe) };
}

/** The nation whose rules the house body follows: its bow and watch band, its in-house programs, its
 *  build and upgrade permission, the recipe gate while no worker is bound. Undefined for a house of a set
 *  every nation shares (a wall, a wonder). */
export function houseNationOf(content: ContentSet, house: HouseKey): number | undefined {
  return houseLookOf(content, house)?.nation;
}

/** The look `house` stands as once upgraded to `targetType`, a tier above its type in its upgrade chain;
 *  undefined where its line has no such tier. */
export function houseUpgradedLook(
  content: ContentSet,
  house: HouseKey,
  targetType: number,
): number | undefined {
  const look = houseLookOf(content, house);
  if (look === undefined || look.typeId === targetType) return undefined;
  return upgradedLook(contentIndex(content).looks, look, targetType)?.id;
}

/** Whether the house has a higher tier to rise to: one its own set has a look of. */
export function houseRises(content: ContentSet, house: HouseKey): boolean {
  return (contentIndex(content).looks.upgradeLines[house.look]?.size ?? 0) > 0;
}

/** The house's max hit points, or undefined for a look that carries none. */
export function houseHitpointsOf(content: ContentSet, house: HouseKey): number | undefined {
  return houseLookOf(content, house)?.hitpoints;
}

/** What raising the house costs before the match's building cost factor: from scratch, or upgrading it
 *  straight to `upgradeTarget`; empty for a house without that tier above it. */
export function houseCostOf(
  content: ContentSet,
  house: HouseKey,
  upgradeTarget?: number,
): readonly GoodQuantity[] {
  const bills = contentIndex(content).lookBills;
  const bill =
    upgradeTarget === undefined
      ? bills.construction[house.look]
      : bills.upgrades[house.look]?.get(upgradeTarget);
  return bill ?? [];
}

/** The looks a seat building with `nation` may start `typeId` as, the build menu's offer for the
 *  nation, its default look first; empty where the nation builds no such type. */
export function startableHouses(content: ContentSet, nation: number, typeId: number): readonly LookEntry[] {
  return startableLooks(contentIndex(content).looks, nation, typeId);
}
