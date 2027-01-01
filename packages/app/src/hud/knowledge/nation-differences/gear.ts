import type { GoodQuantity, VehicleTribeTraits } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type {
  KnowledgeBase,
  KnowledgeVehicle,
  KnowledgeWeapon,
} from '@open-northland/world-view/knowledge/model';
import { buildingCost, buildingCostGoods } from '../base.js';
import { weaponLabel } from '../calculator.js';
import {
  type CombatTarget,
  clipSeconds,
  isHeroWeapon,
  landed,
  WEAPON_TABLE_TARGETS,
  weaponsOf,
} from '../combat.js';
import { numberText, preciseSecondsText, stepsText, wholeText } from '../entry-format.js';
import { PERCENT } from '../facts/reader.js';
import { nationHas } from '../nations.js';
import {
  type BetterWay,
  type DifferenceSubject,
  differencesOf,
  modifierText,
  type NationDifference,
  type NationRule,
  verdictOf,
} from './model.js';
import { armourSubject, goodSubject } from './subjects.js';

const copy = () => messages().knowledge.entry.nation;
const pctText = (pct: number): string => `${numberText(pct)}%`;
/** How many pieces more or fewer than the standard, left blank for as many. */
const addedPieces = (pieces: number): string =>
  pieces === 0
    ? ''
    : formatMessage(copy().values.pieces, { amount: formatNumber(pieces, 0, 0, true, 'exceptZero') });

function weaponSubject(base: KnowledgeBase, weapon: KnowledgeWeapon): DifferenceSubject {
  if (weapon.goodType !== null) return goodSubject(base, weapon.goodType);
  return { text: weaponLabel(weapon), entry: null };
}

/** The weapon rows a player arms people with, each id once and fists last: heroes are no trait of a nation,
 *  and a catapult's row is its vehicle's. */
function weaponRows(base: KnowledgeBase): readonly KnowledgeWeapon[] {
  const siege = new Set(base.vehicles.map((vehicle) => vehicle.jobType));
  const rows = new Map<string, KnowledgeWeapon>();
  for (const { typeId } of base.tribes) {
    for (const weapon of weaponsOf(base, typeId)) {
      const met = weapon.usable && !isHeroWeapon(weapon);
      if (met && !siege.has(weapon.jobType ?? -1) && !rows.has(weapon.id)) rows.set(weapon.id, weapon);
    }
  }
  return [...rows.values()].sort((a, b) => Number(a.goodType === null) - Number(b.goodType === null));
}

const isBareTarget = (target: CombatTarget): boolean => target.person && target.good === null;

const rowOf = (base: KnowledgeBase, tribe: number, { id }: KnowledgeWeapon): KnowledgeWeapon | undefined =>
  weaponsOf(base, tribe).find((row) => row.id === id);

const missileSpeed = (base: KnowledgeBase, tribe: number, { id }: KnowledgeWeapon): number | null =>
  base.content.weapons.find((row) => row.tribeType === tribe && row.id === id)?.speed ?? null;

/** The nations `row` sets off the standard. */
const offStandard = (row: NationDifference): readonly number[] =>
  [...row.values.keys()].filter((tribe) => verdictOf(row, tribe) !== 'same');

/** The blow at a bare man, with the other targets it changes on folded under it; a target some nation
 *  differs on while its bare blow is the standard one keeps a row of its own. */
function damageDifferences(base: KnowledgeBase, weapon: KnowledgeWeapon): readonly NationDifference[] {
  const text = copy().rows;
  const rows = WEAPON_TABLE_TARGETS.flatMap((target) => {
    const name = armourSubject(base, target).text;
    return differencesOf(base, {
      group: 'weapons',
      label: isBareTarget(target) ? text.bareDamage : formatMessage(text.damage, { target: name }),
      subjects: [weaponSubject(base, weapon)],
      relative: 'amount',
      read: (tribe) => {
        const row = rowOf(base, tribe, weapon);
        return row === undefined ? undefined : landed(row, target);
      },
      write: wholeText,
    }).map((row) => ({ row, target, name }));
  });
  const [first, ...more] = rows;
  if (first === undefined || !isBareTarget(first.target)) return rows.map(({ row }) => row);
  const led = new Set(offStandard(first.row));
  const foldable = (row: NationDifference): boolean => offStandard(row).every((tribe) => led.has(tribe));
  return [
    {
      ...first.row,
      folded: more.flatMap(({ row, name }) => (foldable(row) ? [{ ...row, label: name }] : [])),
    },
    ...more.flatMap(({ row }) => (foldable(row) ? [] : [row])),
  ];
}

function weaponDifferences(base: KnowledgeBase, weapon: KnowledgeWeapon): readonly NationDifference[] {
  const text = copy().rows;
  const stat = (
    label: string,
    better: BetterWay,
    read: (row: KnowledgeWeapon, tribe: number) => number | null,
    write: (amount: number) => string,
    more: Pick<NationRule, 'note' | 'relative'> = {},
  ): readonly NationDifference[] =>
    differencesOf(base, {
      group: 'weapons',
      label,
      better,
      subjects: [weaponSubject(base, weapon)],
      read: (tribe) => {
        const row = rowOf(base, tribe, weapon);
        return row === undefined ? undefined : (read(row, tribe) ?? undefined);
      },
      write,
      ...more,
    });
  const relative = { relative: 'amount' } as const;
  const shieldless = (tribe: number): string =>
    rowOf(base, tribe, weapon)?.arrowBlockPct == null ? copy().notes.noShield : '';
  return [
    ...damageDifferences(base, weapon),
    ...stat(text.blowsPerAttack, 'higher', (row) => row.blows, numberText, relative),
    ...stat(text.cadence, 'lower', clipSeconds, preciseSecondsText, { relative: 'time' }),
    ...stat(
      text.reach,
      'higher',
      (row) => row.maxRange,
      (nodes) => stepsText(nodes),
      relative,
    ),
    ...stat(
      text.nearest,
      'lower',
      (row) => row.minRange,
      (nodes) => stepsText(nodes),
      relative,
    ),
    ...stat(
      text.missileSpeed,
      'higher',
      (row, tribe) => missileSpeed(base, tribe, row),
      numberText,
      relative,
    ),
    ...stat(text.weight, 'lower', (row) => row.weight, numberText, relative),
    ...stat(text.shieldArrows, 'higher', (row) => row.arrowBlockPct ?? 0, pctText, { note: shieldless }),
    ...stat(text.shieldCut, 'higher', (row) => PERCENT - (row.damageTakenPct ?? PERCENT), pctText),
  ];
}

const vehicleSubject = ({ id, name }: KnowledgeVehicle): DifferenceSubject => ({
  text: name,
  entry: { kind: 'vehicle', id },
});

/** A rule of `vehicle`, which has a value only for the nations that build it. */
function vehicleRule(
  base: KnowledgeBase,
  vehicle: KnowledgeVehicle,
  rule: Omit<NationRule, 'group' | 'subjects'>,
): readonly NationDifference[] {
  const built = (tribe: number): boolean => nationHas(base, { kind: 'vehicle', id: vehicle.id }, tribe);
  return differencesOf(base, {
    ...rule,
    group: 'vehicles',
    subjects: [vehicleSubject(vehicle)],
    read: (tribe) => (built(tribe) ? rule.read(tribe) : undefined),
  });
}

type VehicleRow = (base: KnowledgeBase, vehicle: KnowledgeVehicle) => readonly NationDifference[];

/** One reader per departure a tribe's vehicle may have, as the trait rows. */
const VEHICLE_ROWS: { readonly [Trait in keyof VehicleTribeTraits]-?: VehicleRow } = {
  speedPct: (base, vehicle) =>
    vehicleRule(base, vehicle, {
      label: copy().rows.vehicleSpeed,
      standard: PERCENT,
      read: (tribe) =>
        Math.round((vehicle.moveTicks * PERCENT) / (vehicle.tribes[tribe]?.moveTicks ?? vehicle.moveTicks)),
      write: modifierText,
    }),
  hitpointsPct: (base, vehicle) =>
    vehicleRule(base, vehicle, {
      label: copy().rows.vehicleHealth,
      relative: 'amount',
      standard: vehicle.hitpoints,
      read: (tribe) => vehicle.tribes[tribe]?.hitpoints ?? vehicle.hitpoints,
      write: wholeText,
    }),
  passengerSlots: (base, vehicle) =>
    vehicleRule(base, vehicle, {
      label: copy().rows.vehicleSeats,
      relative: 'amount',
      standard: vehicle.passengerSlots,
      read: (tribe) => vehicle.tribes[tribe]?.passengerSlots ?? vehicle.passengerSlots,
      write: numberText,
    }),
  deckArchers: (base, vehicle) => {
    const row = base.content.vehicles.find(({ id }) => id === vehicle.id);
    return vehicleRule(base, vehicle, {
      label: copy().rows.deckArchers,
      relative: 'amount',
      standard: systems.DECK_ARCHER_LIMIT,
      read: (tribe) => row?.tribes[tribe]?.deckArchers ?? systems.DECK_ARCHER_LIMIT,
      write: numberText,
    });
  },
};

/** The catapults nations build in place of the common one, against it. */
function siegeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const engines = base.vehicles.filter((vehicle) => vehicle.vehicleClass === 'siege');
  const engineOf = (tribe: number): KnowledgeVehicle | undefined =>
    engines.find(({ id }) => nationHas(base, { kind: 'vehicle', id }, tribe));
  const [common] = engines;
  if (common === undefined) return [];
  const own = engines.filter((engine) => engine !== common).map(vehicleSubject);
  const stat = (
    label: string,
    standard: number,
    read: (engine: KnowledgeVehicle, tribe: number) => number,
    write: (amount: number) => string,
    more: Pick<NationRule, 'better' | 'relative' | 'unit'> = {},
  ): readonly NationDifference[] =>
    differencesOf(base, {
      group: 'vehicles',
      label,
      subjects: own,
      gloss: formatMessage(copy().basis, { name: common.name }),
      ...more,
      standard,
      read: (tribe) => {
        const engine = engineOf(tribe);
        return engine === undefined ? undefined : read(engine, tribe);
      },
      write,
    });
  const yardOf = (engine: KnowledgeVehicle) => base.buildingById.get(engine.id);
  const amountOf = (cost: readonly GoodQuantity[] | undefined, good: number): number =>
    cost?.find((row) => row.goodType === good)?.amount ?? 0;
  /** What `tribe`'s yard takes of `good` to build the engine. */
  const costOf = (engine: KnowledgeVehicle, tribe: number, good: number): number => {
    const yard = yardOf(engine);
    return amountOf(yard && buildingCost(yard, tribe), good);
  };
  const goods = new Set(
    engines.flatMap((engine) => {
      const yard = yardOf(engine);
      return yard === undefined ? [] : [...buildingCostGoods(yard)];
    }),
  );
  const burns = (engine: KnowledgeVehicle): number =>
    base.content.vehicles.find(({ id }) => id === engine.id)?.burningShots === true ? 1 : 0;
  const text = copy();
  return [
    ...stat(
      text.rows.vehicleSpeed,
      PERCENT,
      (engine) => Math.round((common.moveTicks * PERCENT) / engine.moveTicks),
      modifierText,
    ),
    ...stat(text.rows.vehicleHealth, common.hitpoints, (engine) => engine.hitpoints, wholeText, {
      relative: 'amount',
    }),
    ...stat(text.rows.shotDamage, PERCENT, (engine) => engine.shotDamagePct ?? PERCENT, modifierText),
    ...stat(text.rows.burningShots, 0, burns, (amount) => (amount > 0 ? text.values.yes : '')),
    ...[...goods].flatMap((good) =>
      stat(
        text.rows.buildCost,
        0,
        (engine, tribe) => costOf(engine, tribe, good) - amountOf(yardOf(common)?.cost, good),
        addedPieces,
        { better: 'lower', unit: good },
      ),
    ),
  ];
}

export function gearDifferences(base: KnowledgeBase): readonly NationDifference[] {
  return [
    ...weaponRows(base).flatMap((weapon) => weaponDifferences(base, weapon)),
    ...base.vehicles.flatMap((vehicle) => Object.values(VEHICLE_ROWS).flatMap((rows) => rows(base, vehicle))),
    ...siegeDifferences(base),
  ];
}
