import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../base.js';
import { gearDifferences } from './gear.js';
import { type DifferenceGroup, mergeAlike, type NationDifference } from './model.js';
import { recipeDifferences } from './recipes.js';
import { traitDifferences } from './traits.js';

export {
  type DifferenceGroup,
  type DifferenceSubject,
  type DifferenceValue,
  type NationDifference,
  type Verdict,
  verdictOf,
} from './model.js';

/** In reading order. */
export const DIFFERENCE_GROUPS: readonly DifferenceGroup[] = [
  'economy',
  'soldiers',
  'weapons',
  'vehicles',
  'heroes',
];

const rowsByBase = new WeakMap<KnowledgeBase, readonly NationDifference[]>();

/** Every rule the playable nations do not all share, read from the content the game plays. */
export function nationDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const known = rowsByBase.get(base);
  if (known !== undefined) return known;
  const rows = mergeAlike([...traitDifferences(base), ...recipeDifferences(base), ...gearDifferences(base)]);
  rowsByBase.set(base, rows);
  return rows;
}

/** The houses whose hit points differ by nation. */
export function housesByHealth(base: KnowledgeBase): readonly KnowledgeBuilding[] {
  return base.buildings.filter((house) => {
    const pools = base.tribes.flatMap(({ typeId }) => buildingHitpoints(house, typeId) ?? []);
    return new Set(pools).size > 1;
  });
}
