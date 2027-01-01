import { VIKING } from '@open-northland/content/catalog/buildings';
import { isMilitaryJob } from '@open-northland/content/catalog/jobs';
import { type GoodQuantity, SPOILS_HITPOINTS } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type { KnowledgeBase, KnowledgeBuilding } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../base.js';
import { rawUnits } from '../build-cost.js';
import { stepsText, wholeText } from '../entry-format.js';
import { formatFactNumber } from '../facts/reader.js';
import { nationHas } from '../nations.js';
import { HOUSE_MIX, type HouseMix } from './house-mix.js';
import { differencesOf, type NationDifference, type NationRule } from './model.js';
import { houseSubject } from './subjects.js';

/** What each nation's own house of a type sets: the raw goods it takes from the ground up ({@link rawUnits}),
 *  the map points it stands on, or its hit points. */
export type HouseMeasure = 'cost' | 'ground' | 'health';

const BETTER = { cost: 'lower', ground: 'lower', health: 'higher' } as const;

/** The fraction digits an average keeps: a house costs about ten raw goods, so whole ones would hide most
 *  differences. */
const AVERAGE_DIGITS = { cost: 1, ground: 0, health: 0 } as const;

const WRITE_AVERAGE: Readonly<Record<HouseMeasure, (amount: number) => string>> = {
  cost: (goods) => formatFactNumber(goods, AVERAGE_DIGITS.cost),
  ground: (points) => stepsText(points),
  health: wholeText,
};

const READ: Readonly<
  Record<HouseMeasure, (base: KnowledgeBase, house: KnowledgeBuilding, tribe: number) => number | null>
> = {
  cost: (base, house, tribe) => rawUnits(base, houseBill(house, tribe)) || null,
  ground: (_base, house, tribe) => house.houses.get(tribe)?.footprint?.blocked.length || null,
  health: (_base, house, tribe) => buildingHitpoints(house, tribe),
};

/** What `tribe`'s own look of `house` costs from the ground up, the goods in one order in every bill. */
export const houseBill = (house: KnowledgeBuilding, tribe: number): readonly GoodQuantity[] =>
  [...(house.houses.get(tribe)?.totalCost ?? [])].sort((a, b) => a.goodType - b.goodType);

const billKey = (bill: readonly GoodQuantity[]): string =>
  bill.map(({ goodType, amount }) => `${goodType}:${amount}`).join(' ');

/** Whether two nations pay for `house` with other goods or amounts. */
export const billsDiffer = (house: KnowledgeBuilding, a: number, b: number): boolean =>
  billKey(houseBill(house, a)) !== billKey(houseBill(house, b));

/** How many archers `tribe`'s own look of `house` posts. */
export const houseArchers = (house: KnowledgeBuilding, tribe: number): number =>
  (house.houses.get(tribe)?.workers ?? [])
    .filter((post) => isMilitaryJob(post.jobType))
    .reduce((sum, post) => sum + post.count, 0);

/** The towers `tribe` raises itself, the lowest first. */
export const raisedTowers = (base: KnowledgeBase, tribe: number): readonly KnowledgeBuilding[] =>
  systems.nationTowers(base.content, tribe).flatMap(({ typeId }) => base.buildingByType.get(typeId) ?? []);

/** A row per tower level: the archers each nation's tower of that level posts. A nation whose one tower has no
 *  levels stands on the first. */
export function towerArchers(base: KnowledgeBase): readonly NationDifference[] {
  const { rows } = messages().knowledge.entry.nation;
  const towers = new Map(base.tribes.map(({ typeId }) => [typeId, raisedTowers(base, typeId)]));
  const levels = Math.max(0, ...[...towers.values()].map((raised) => raised.length));
  return Array.from({ length: levels }, (_, level) => level).flatMap((level) => {
    const at = (tribe: number): KnowledgeBuilding | undefined => towers.get(tribe)?.[level];
    const named = at(VIKING) ?? base.tribes.flatMap(({ typeId }) => at(typeId) ?? [])[0];
    if (named === undefined) return [];
    return differencesOf(base, {
      group: 'buildings',
      label: rows.towerArchers,
      holder: houseSubject(base, named.typeId),
      // A level the Vikings lack is all gain.
      ...(at(VIKING) === undefined ? { standard: 0 } : {}),
      read: (tribe) => {
        const tower = at(tribe);
        return tower === undefined ? undefined : houseArchers(tower, tribe);
      },
      write: wholeText,
    });
  });
}

/** A row per market that takes spoils of war: what an enemy soldier brings the nation that raises it. */
export function spoilsOfWar(base: KnowledgeBase): readonly NationDifference[] {
  const { notes, rows, values } = messages().knowledge.entry.nation;
  return base.buildings.flatMap((house) => {
    const spoils = house.row.market?.spoils;
    if (spoils === undefined) return [];
    return differencesOf(base, {
      group: 'soldiers',
      label: rows.spoils,
      article: 'bazaar',
      holder: houseSubject(base, house.typeId),
      standard: 0,
      read: (tribe) => (nationHas(base, { kind: 'building', id: house.id }, tribe) ? spoils.soldier : 0),
      write: (value) =>
        value === 0 ? values.none : formatMessage(values.perSoldier, { value: wholeText(value) }),
      note: () =>
        formatMessage(notes.spoils, {
          soldier: wholeText(spoils.soldier),
          civilian: wholeText(spoils.civilian),
          building: wholeText(spoils.building),
          hitpoints: wholeText(SPOILS_HITPOINTS),
        }),
    });
  });
}

/** What `tribe`'s own look of `house` measures; undefined for one it does not build. */
function measured(
  base: KnowledgeBase,
  house: KnowledgeBuilding,
  measure: HouseMeasure,
  tribe: number,
): number | undefined {
  return nationHas(base, { kind: 'building', id: house.id }, tribe)
    ? (READ[measure](base, house, tribe) ?? undefined)
    : undefined;
}

/** A row per house `measure` sets apart, against the Vikings' own; one they do not build is judged by none. */
export function houseDifferences(base: KnowledgeBase, measure: HouseMeasure): readonly NationDifference[] {
  return base.buildings.flatMap((house) => {
    const read = (tribe: number): number | undefined => measured(base, house, measure, tribe);
    const viking = read(VIKING);
    const builders = base.tribes.filter(({ typeId }) => read(typeId) !== undefined);
    return differencesOf(base, {
      group: 'buildings',
      label: house.name,
      holder: houseSubject(base, house.typeId),
      better: viking === undefined ? 'neither' : BETTER[measure],
      relative: 'amount',
      ...(viking === undefined ? {} : { standard: viking }),
      read,
      write: wholeText,
      // The same count of raw goods may still be other goods.
      stands:
        measure === 'cost' &&
        new Set(builders.map(({ typeId }) => billKey(houseBill(house, typeId)))).size > 1,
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
  const scale = 10 ** AVERAGE_DIGITS[measure];
  const average = (tribe: number): number => {
    const sum = counted.reduce((all, { amounts, weight }) => all + weight * (amounts.get(tribe) ?? 0), 0);
    return Math.round((scale * sum) / houses) / scale;
  };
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
  const label = { cost: rows.averageCost, ground: rows.averageGround, health: rows.averageHealth }[measure];
  return averageRow(base, measure, { label, write }, (_house, differ) => (differ ? 1 : 0));
}

/** {@link averageHouse} with each house counted as often as a computer player's town has it standing. */
export function weightedHouse(
  base: KnowledgeBase,
  measure: HouseMeasure,
  standing: HouseMix['standing'] = HOUSE_MIX.standing,
): NationDifference | null {
  const { rows } = messages().knowledge.entry.nation;
  const label = { cost: rows.weightedCost, ground: rows.weightedGround, health: rows.weightedHealth }[
    measure
  ];
  const text = { label, write: WRITE_AVERAGE[measure] };
  return averageRow(base, measure, text, (house, differ) => (differ ? (standing[house.id] ?? 0) : 0));
}

/** The average health of the houses that shoot from an alarm, counted as {@link weightedHouse} does: what an
 *  attacker has to break for each defended house he meets. Each nation is judged by the ones it builds itself,
 *  since their towers, most of them, are not all of the same types. */
export function defenceHealth(
  base: KnowledgeBase,
  standing: HouseMix['standing'] = HOUSE_MIX.standing,
): NationDifference | null {
  const defences = base.buildings.flatMap((house) => {
    if (house.shelterCapacity === 0) return [];
    const health = new Map(
      base.tribes.flatMap(({ typeId }) => {
        const own = measured(base, house, 'health', typeId);
        return own === undefined ? [] : [[typeId, own] as const];
      }),
    );
    // The mix is a mean over every nation's towns, so a house only some build stands that much oftener in theirs.
    const weight = ((standing[house.id] ?? 0) * base.tribes.length) / Math.max(1, health.size);
    return weight === 0 ? [] : [{ health, weight }];
  });
  const average = (tribe: number): number | undefined => {
    const own = defences.filter(({ health }) => health.has(tribe));
    const houses = own.reduce((all, { weight }) => all + weight, 0);
    if (houses === 0) return undefined;
    return Math.round(
      own.reduce((all, { health, weight }) => all + weight * (health.get(tribe) ?? 0), 0) / houses,
    );
  };
  const standard = average(VIKING);
  if (standard === undefined) return null;
  const [row] = differencesOf(base, {
    group: 'buildings',
    label: messages().knowledge.entry.nation.rows.defenceHealth,
    write: WRITE_AVERAGE.health,
    better: BETTER.health,
    relative: 'amount',
    standard,
    read: average,
  });
  return row ?? null;
}
