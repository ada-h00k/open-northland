import type { VehicleTribeTraits } from '@open-northland/data';
import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type {
  KnowledgeBase,
  KnowledgeVehicle,
  KnowledgeWeapon,
} from '@open-northland/world-view/knowledge/model';
import { weaponLabel } from '../calculator.js';
import {
  type CombatTarget,
  clipSeconds,
  isHeroWeapon,
  isNamedHeroWeapon,
  landed,
  targetName,
  weaponsOf,
  weaponTableTargets,
} from '../combat.js';
import { numberText, preciseSecondsText, stepsText, wholeText } from '../entry-format.js';
import { PERCENT } from '../facts/reader.js';
import { nationHas } from '../nations.js';
import {
  type BetterWay,
  type DifferenceGroup,
  type DifferenceSubject,
  differencesOf,
  type NationDifference,
} from './model.js';
import { goodSubject, jobSubject } from './subjects.js';

const copy = () => messages().knowledge.entry.nation;
const pctText = (pct: number): string => `${numberText(pct)}%`;

function weaponSubject(base: KnowledgeBase, weapon: KnowledgeWeapon): DifferenceSubject {
  if (isHeroWeapon(weapon) && weapon.jobType !== null) return jobSubject(base, weapon.jobType);
  if (weapon.goodType !== null) return goodSubject(base, weapon.goodType);
  return { text: weaponLabel(weapon), entry: null };
}

/** The weapon rows a player meets, each id once: a nameless hero's is left out, a catapult's is its vehicle's. */
function weaponRows(base: KnowledgeBase): readonly KnowledgeWeapon[] {
  const siege = new Set(base.vehicles.map((vehicle) => vehicle.jobType));
  const rows = new Map<string, KnowledgeWeapon>();
  for (const { typeId } of base.tribes) {
    for (const weapon of weaponsOf(base, typeId)) {
      const met = weapon.usable && (!isHeroWeapon(weapon) || isNamedHeroWeapon(weapon));
      if (met && !siege.has(weapon.jobType ?? -1) && !rows.has(weapon.id)) rows.set(weapon.id, weapon);
    }
  }
  return [...rows.values()];
}

/** `own` over `standard` as the share it changes by: +25%, -10%. */
const changeText = (own: number, standard: number): string =>
  standard === 0
    ? ''
    : `${formatNumber(Math.round((own / standard - 1) * PERCENT), 0, 0, true, 'exceptZero')}%`;

const isBareTarget = (target: CombatTarget): boolean => target.person && target.good === null;

const rowOf = (base: KnowledgeBase, tribe: number, { id }: KnowledgeWeapon): KnowledgeWeapon | undefined =>
  weaponsOf(base, tribe).find((row) => row.id === id);

const weaponGroup = (weapon: KnowledgeWeapon): DifferenceGroup =>
  isHeroWeapon(weapon) ? 'heroes' : 'weapons';

/** The blow at a bare man, with the other targets it changes on listed in its note; a weapon whose bare blow
 *  is the standard one has a row per target it differs on. */
function damageDifferences(base: KnowledgeBase, weapon: KnowledgeWeapon): readonly NationDifference[] {
  const rows = weaponTableTargets(base).flatMap((target) =>
    differencesOf(base, {
      group: weaponGroup(weapon),
      label: formatMessage(copy().rows.damage, { target: targetName(target) }),
      subjects: [weaponSubject(base, weapon)],
      read: (tribe) => {
        const row = rowOf(base, tribe, weapon);
        return row === undefined ? undefined : landed(row, target);
      },
      write: wholeText,
      writeChange: changeText,
    }).map((row) => ({ row, target })),
  );
  const [first, ...more] = rows;
  if (first === undefined || !isBareTarget(first.target)) return rows.map(({ row }) => row);
  const noteOf = (tribe: number): string =>
    more
      .flatMap(({ row, target }) => {
        const own = row.values.get(tribe);
        return own === undefined || own.amount === row.standard.amount
          ? []
          : [`${targetName(target)} ${row.standard.text} → ${own.text}`.replaceAll(' ', '\u00a0')];
      })
      .join(' · ');
  return [
    { ...first.row, notes: new Map([...first.row.values.keys()].map((tribe) => [tribe, noteOf(tribe)])) },
  ];
}

function weaponDifferences(base: KnowledgeBase, weapon: KnowledgeWeapon): readonly NationDifference[] {
  const text = copy().rows;
  const stat = (
    label: string,
    better: BetterWay,
    read: (row: KnowledgeWeapon) => number | null,
    write: (amount: number) => string,
    note?: (tribe: number) => string,
  ): readonly NationDifference[] =>
    differencesOf(base, {
      group: weaponGroup(weapon),
      label,
      better,
      subjects: [weaponSubject(base, weapon)],
      read: (tribe) => {
        const row = rowOf(base, tribe, weapon);
        return row === undefined ? undefined : (read(row) ?? undefined);
      },
      write,
      ...(note === undefined ? {} : { note }),
    });
  const shieldless = (tribe: number): string =>
    rowOf(base, tribe, weapon)?.arrowBlockPct == null ? copy().notes.noShield : '';
  return [
    ...damageDifferences(base, weapon),
    ...stat(text.blowsPerAttack, 'higher', (row) => row.blows, numberText),
    ...stat(text.cadence, 'lower', clipSeconds, preciseSecondsText),
    ...stat(
      text.reach,
      'higher',
      (row) => row.maxRange,
      (nodes) => stepsText(nodes),
    ),
    ...stat(
      text.nearest,
      'lower',
      (row) => row.minRange,
      (nodes) => stepsText(nodes),
    ),
    // No weight slows a hero.
    ...(isHeroWeapon(weapon) ? [] : stat(text.weight, 'lower', (row) => row.weight, numberText)),
    ...stat(text.shieldArrows, 'higher', (row) => row.arrowBlockPct ?? 0, pctText, shieldless),
    ...stat(text.shieldTaken, 'lower', (row) => row.damageTakenPct ?? PERCENT, pctText),
  ];
}

const vehicleSubject = ({ id, name }: KnowledgeVehicle): DifferenceSubject => ({
  text: name,
  entry: { kind: 'vehicle', id },
});

type VehicleRow = (base: KnowledgeBase, vehicle: KnowledgeVehicle) => readonly NationDifference[];

/** One reader per departure a tribe's vehicle may have, as the trait rows. */
const VEHICLE_ROWS: { readonly [Trait in keyof VehicleTribeTraits]-?: VehicleRow } = {
  speedPct: (base, vehicle) =>
    differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.vehicleSpeed,
      subjects: [vehicleSubject(vehicle)],
      standard: PERCENT,
      read: (tribe) =>
        Math.round((vehicle.moveTicks * PERCENT) / (vehicle.tribes[tribe]?.moveTicks ?? vehicle.moveTicks)),
      write: pctText,
    }),
  hitpointsPct: (base, vehicle) =>
    differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.vehicleHealth,
      subjects: [vehicleSubject(vehicle)],
      standard: vehicle.hitpoints,
      read: (tribe) => vehicle.tribes[tribe]?.hitpoints ?? vehicle.hitpoints,
      write: wholeText,
    }),
  passengerSlots: (base, vehicle) =>
    differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.vehicleSeats,
      subjects: [vehicleSubject(vehicle)],
      standard: vehicle.passengerSlots,
      read: (tribe) => vehicle.tribes[tribe]?.passengerSlots ?? vehicle.passengerSlots,
      write: numberText,
    }),
  deckArchers: (base, vehicle) => {
    const row = base.content.vehicles.find(({ id }) => id === vehicle.id);
    return differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.deckArchers,
      subjects: [vehicleSubject(vehicle)],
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
    read: (engine: KnowledgeVehicle) => number,
    write: (amount: number) => string,
  ): readonly NationDifference[] =>
    differencesOf(base, {
      group: 'vehicles',
      label,
      subjects: own,
      standard,
      read: (tribe) => {
        const engine = engineOf(tribe);
        return engine === undefined ? undefined : read(engine);
      },
      write,
    });
  const burns = (engine: KnowledgeVehicle): number =>
    base.content.vehicles.find(({ id }) => id === engine.id)?.burningShots === true ? 1 : 0;
  const text = copy();
  return [
    ...stat(
      text.rows.vehicleSpeed,
      PERCENT,
      (engine) => Math.round((common.moveTicks * PERCENT) / engine.moveTicks),
      pctText,
    ),
    ...stat(text.rows.vehicleHealth, common.hitpoints, (engine) => engine.hitpoints, wholeText),
    ...stat(text.rows.shotDamage, PERCENT, (engine) => engine.shotDamagePct ?? PERCENT, pctText),
    ...stat(text.rows.burningShots, 0, burns, (amount) => (amount > 0 ? text.values.yes : text.values.no)),
  ];
}

export function gearDifferences(base: KnowledgeBase): readonly NationDifference[] {
  return [
    ...weaponRows(base).flatMap((weapon) => weaponDifferences(base, weapon)),
    ...base.vehicles.flatMap((vehicle) => Object.values(VEHICLE_ROWS).flatMap((rows) => rows(base, vehicle))),
    ...siegeDifferences(base),
  ];
}
