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

/** What `tribe`'s own look of `house` measures; undefined for one it does not build. */
function measured(
  base: KnowledgeBase,
  house: KnowledgeBuilding,
  measure: HouseMeasure,
  tribe: number,
): number | undefined {
  return nationHas(base, { kind: 'building', id: house.id }, tribe)
    ? (READ[measure](house, tribe) ?? undefined)
    : undefined;
}

/** A row per house `measure` sets apart, against the Vikings' own; one they do not build is judged by none. */
export function houseDifferences(base: KnowledgeBase, measure: HouseMeasure): readonly NationDifference[] {
  return base.buildings.flatMap((house) => {
    const read = (tribe: number): number | undefined => measured(base, house, measure, tribe);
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

/** The average of `measure` over the houses every nation builds, each counted as many `times` as told of it
 *  and of whether the nations' looks of it `differ`; null when none counts or the nations come out even. */
function averageRow(
  base: KnowledgeBase,
  measure: HouseMeasure,
  text: Pick<NationRule, 'label' | 'write'>,
  times: (house: KnowledgeBuilding, differ: boolean) => number,
): NationDifference | null {
  const counted = base.buildings.flatMap((house) => {
    const amounts = new Map(
      base.tribes.map(({ typeId }) => [typeId, measured(base, house, measure, typeId)]),
    );
    const values = new Set(amounts.values());
    return values.has(undefined) ? [] : [{ amounts, weight: times(house, values.size > 1) }];
  });
  const houses = counted.reduce((sum, { weight }) => sum + weight, 0);
  if (houses === 0) return null;
  const average = (tribe: number): number =>
    Math.round(
      counted.reduce((sum, { amounts, weight }) => sum + weight * (amounts.get(tribe) ?? 0), 0) / houses,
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

/** What a nation's house measures on average, every house that differs counted once. */
export function averageHouse(
  base: KnowledgeBase,
  measure: HouseMeasure,
  write: (amount: number) => string = WRITE_AVERAGE[measure],
): NationDifference | null {
  const { rows } = messages().knowledge.entry.nation;
  const label = measure === 'ground' ? rows.averageGround : rows.averageHealth;
  return averageRow(base, measure, { label, write }, (_house, differ) => (differ ? 1 : 0));
}

/** {@link averageHouse} with each house counted as often as a computer player's town has it standing. */
export function weightedHouse(
  base: KnowledgeBase,
  measure: HouseMeasure,
  standing: HouseMix['standing'] = HOUSE_MIX.standing,
): NationDifference | null {
  const { rows } = messages().knowledge.entry.nation;
  const label = measure === 'ground' ? rows.weightedGround : rows.weightedHealth;
  const text = { label, write: WRITE_AVERAGE[measure] };
  return averageRow(base, measure, text, (house, differ) => (differ ? (standing[house.id] ?? 0) : 0));
}

/** The average health of the houses that shoot from an alarm, counted as {@link weightedHouse} does: what an
 *  attacker has to break for each defended house he meets. The ones alike in every nation count too, since the
 *  towers are most of them. */
export function defenceHealth(
  base: KnowledgeBase,
  standing: HouseMix['standing'] = HOUSE_MIX.standing,
): NationDifference | null {
  const label = messages().knowledge.entry.nation.rows.defenceHealth;
  const text = { label, write: WRITE_AVERAGE.health };
  return averageRow(base, 'health', text, (house) =>
    house.shelterCapacity > 0 ? (standing[house.id] ?? 0) : 0,
  );
}
