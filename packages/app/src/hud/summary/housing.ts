import type { BuildingType, GoodType } from '@open-northland/data';
import { homeFamilyCapacityView, type WorldSnapshot } from '@open-northland/sim';
import { homeFamiliesOf, isFinishedBuilding } from '@open-northland/world/game/snapshot/index';
import { ownedBuildingsOfType } from '../details-panel/model/building.js';

/** The families in a seat's homes beside those the homes take. */
export interface Housing {
  readonly families: number;
  readonly places: number;
}

/** A home being upgraded counts with the finished ones, since its families keep it. */
export function housingOf(
  snapshot: WorldSnapshot,
  player: number,
  types: readonly BuildingType[],
  goods: readonly GoodType[],
): Housing {
  let families = 0;
  let places = 0;
  for (const type of types) {
    if (type.kind !== 'home') continue;
    for (const home of ownedBuildingsOfType(snapshot, player, type.typeId)) {
      if (!isFinishedBuilding(home) && home.components.Upgrading === undefined) continue;
      families += homeFamiliesOf(snapshot, home.id)?.length ?? 0;
      places += homeFamilyCapacityView(snapshot, home.id, type, goods);
    }
  }
  return { families, places };
}
