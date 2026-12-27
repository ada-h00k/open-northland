import { VIKING } from '@open-northland/content/catalog/buildings';
import { messages } from '@open-northland/i18n';
import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../base.js';
import { stepsText, wholeText } from '../entry-format.js';
import { nationHas } from '../nations.js';
import { HOUSE_MIX, type HouseMix } from './house-mix.js';
import { differencesOf, type NationDifference, type NationRule } from './model.js';
import { houseSubject } from './subjects.js';

/** What each nation's own house of a type sets: the map points it stands on, or its hit points. */
export type HouseMeasure = 'ground' | 'health';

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

/** The average of `measure` over the houses that differ and every nation builds, each counted as many `times`
 *  as its id gets; null when none counts. */
function averageRow(
  base: KnowledgeBase,
  measure: HouseMeasure,
  text: Pick<NationRule, 'gloss' | 'label' | 'write'>,
  times: (building: string) => number,
): NationDifference | null {
  const shared = houseDifferences(base, measure)
    .filter((row) => row.values.size === base.tribes.length)
    .map(({ holder, values }) => ({ values, weight: times(holder?.entry?.id ?? '') }));
  const houses = shared.reduce((sum, { weight }) => sum + weight, 0);
  if (houses === 0) return null;
  const average = (tribe: number): number =>
    Math.round(
      shared.reduce((sum, { values, weight }) => sum + weight * (values.get(tribe)?.amount ?? 0), 0) / houses,
    );
  const [row] = differencesOf(base, {
    ...text,
    group: 'buildings',
    better: BETTER[measure],
    relative: 'amount',
    standard: average(VIKING),
    read: average,
  });
  return row ?? null;
}

/** What a nation's house measures on average, every house counted once. */
export function averageHouse(
  base: KnowledgeBase,
  measure: HouseMeasure,
  write: (amount: number) => string = WRITE_AVERAGE[measure],
): NationDifference | null {
  const { averaged, rows } = messages().knowledge.entry.nation;
  const label = measure === 'ground' ? rows.averageGround : rows.averageHealth;
  return averageRow(base, measure, { gloss: averaged, label, write }, () => 1);
}

/** The average ground with each house counted as often as a computer player's town has it standing. */
export function weightedGround(
  base: KnowledgeBase,
  standing: HouseMix['standing'] = HOUSE_MIX.standing,
): NationDifference | null {
  const { rows, weighted } = messages().knowledge.entry.nation;
  const text = { gloss: weighted, label: rows.weightedGround, write: WRITE_AVERAGE.ground };
  return averageRow(base, 'ground', text, (building) => standing[building] ?? 0);
}
