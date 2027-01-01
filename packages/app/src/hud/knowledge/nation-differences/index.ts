import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { gearDifferences } from './gear.js';
import { averageHouse, defenceHealth, spoilsOfWar, towerArchers, weightedHouse } from './houses.js';
import { type DifferenceGroup, mergeAlike, type NationDifference } from './model.js';
import { craftTimeDifferences, recipeDifferences } from './recipes.js';
import { traitDifferences } from './traits.js';

export {
  averageHouse,
  billsDiffer,
  type HouseMeasure,
  houseArchers,
  houseBill,
  houseDifferences,
  raisedTowers,
} from './houses.js';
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
  'experience',
  'buildings',
  'soldiers',
  'weapons',
  'vehicles',
];

const rowsByBase = new WeakMap<KnowledgeBase, readonly NationDifference[]>();

/** Every rule the playable nations do not all share, read from the content the game plays. */
export function nationDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const known = rowsByBase.get(base);
  if (known !== undefined) return known;
  const rows = [
    ...mergeAlike([
      ...traitDifferences(base),
      ...craftTimeDifferences(base),
      ...[
        averageHouse(base, 'cost'),
        weightedHouse(base, 'cost'),
        averageHouse(base, 'ground'),
        weightedHouse(base, 'ground'),
        averageHouse(base, 'health'),
        weightedHouse(base, 'health'),
        defenceHealth(base),
      ].filter((row) => row !== null),
      ...towerArchers(base),
      ...spoilsOfWar(base),
      ...gearDifferences(base),
    ]),
    ...recipeDifferences(base),
  ];
  rowsByBase.set(base, rows);
  return rows;
}
