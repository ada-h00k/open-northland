import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../base.js';
import { nationHas } from '../nations.js';
import type { Verdict } from './model.js';

/** What each nation's own house of a type sets: its hit points, or the map points it stands on. */
export type HouseMeasure = 'ground' | 'health';

export interface HouseDifference {
  readonly house: KnowledgeBuilding;
  /** By tribe type; a nation without the house is absent. */
  readonly amounts: ReadonlyMap<number, number>;
}

const READ: Readonly<Record<HouseMeasure, (house: KnowledgeBuilding, tribe: number) => number | null>> = {
  ground: (house, tribe) => house.houses.get(tribe)?.footprint?.blocked.length || null,
  health: buildingHitpoints,
};

/** The houses `measure` sets apart between the nations that build them. */
export function houseDifferences(base: KnowledgeBase, measure: HouseMeasure): readonly HouseDifference[] {
  return base.buildings.flatMap((house) => {
    const amounts = new Map<number, number>();
    for (const { typeId } of base.tribes) {
      const amount = READ[measure](house, typeId);
      if (amount !== null && nationHas(base, { kind: 'building', id: house.id }, typeId)) {
        amounts.set(typeId, amount);
      }
    }
    return new Set(amounts.values()).size > 1 ? [{ house, amounts }] : [];
  });
}

/** Whether `tribe` has the best or the worst of the row, unless most nations share it. */
export function houseVerdict({ amounts }: HouseDifference, measure: HouseMeasure, tribe: number): Verdict {
  const own = amounts.get(tribe);
  const all = [...amounts.values()];
  if (own === undefined || all.filter((amount) => amount === own).length * 2 > all.length) return 'same';
  const [best, worst] =
    measure === 'health' ? [Math.max(...all), Math.min(...all)] : [Math.min(...all), Math.max(...all)];
  if (own === best) return 'better';
  return own === worst ? 'worse' : 'same';
}
