import { VIKING } from '@open-northland/content/catalog/buildings';
import { messages } from '@open-northland/i18n';
import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../base.js';
import { stepsText, wholeText } from '../entry-format.js';
import { nationHas } from '../nations.js';
import { differencesOf, type NationDifference } from './model.js';
import { houseSubject } from './subjects.js';

/** What each nation's own house of a type sets: the map points it stands on, or its hit points. */
export type HouseMeasure = 'ground' | 'health';

export const HOUSE_MEASURES: readonly HouseMeasure[] = ['ground', 'health'];
const BETTER = { ground: 'lower', health: 'higher' } as const;

const WRITE_AVERAGE: Readonly<Record<HouseMeasure, (amount: number) => string>> = {
  ground: (points) => stepsText(points),
  health: wholeText,
};

const READ: Readonly<Record<HouseMeasure, (house: KnowledgeBuilding, tribe: number) => number | null>> = {
  ground: (house, tribe) => house.houses.get(tribe)?.footprint?.blocked.length || null,
  health: buildingHitpoints,
};

/** A row per house `measure` sets apart, against the Vikings' own; one they do not build is judged by none. */
export function houseDifferences(base: KnowledgeBase, measure: HouseMeasure): readonly NationDifference[] {
  return base.buildings.flatMap((house) => {
    const read = (tribe: number): number | undefined =>
      nationHas(base, { kind: 'building', id: house.id }, tribe)
        ? (READ[measure](house, tribe) ?? undefined)
        : undefined;
    const viking = read(VIKING);
    return differencesOf(base, {
      group: 'buildings',
      label: house.name,
      holder: houseSubject(base, house.typeId),
      better: viking === undefined ? 'neither' : BETTER[measure],
      relative: 'amount',
      ...(viking === undefined ? {} : { standard: viking }),
      read,
      write: wholeText,
    });
  });
}

/** What a nation's house measures on average over the houses that differ and every nation builds; null when
 *  none does. */
export function averageHouse(
  base: KnowledgeBase,
  measure: HouseMeasure,
  write: (amount: number) => string = WRITE_AVERAGE[measure],
): NationDifference | null {
  const shared = houseDifferences(base, measure).filter((row) => row.values.size === base.tribes.length);
  if (shared.length === 0) return null;
  const { averaged, rows } = messages().knowledge.entry.nation;
  const average = (tribe: number): number =>
    Math.round(shared.reduce((sum, row) => sum + (row.values.get(tribe)?.amount ?? 0), 0) / shared.length);
  const [row] = differencesOf(base, {
    group: 'buildings',
    label: measure === 'ground' ? rows.averageGround : rows.averageHealth,
    gloss: averaged,
    better: BETTER[measure],
    relative: 'amount',
    standard: average(VIKING),
    read: average,
    write,
  });
  return row ?? null;
}
