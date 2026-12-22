import type { VehicleTribeTraits } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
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
  modifierText,
  type NationDifference,
  type NationRule,
  verdictOf,
} from './model.js';
import { armourSubject, goodSubject, jobSubject } from './subjects.js';

const copy = () => messages().knowledge.entry.nation;
const pctText = (pct: number): string => `${numberText(pct)}%`;

function weaponSubject(base: KnowledgeBase, weapon: KnowledgeWeapon): DifferenceSubject {
  if (isHeroWeapon(weapon) && weapon.jobType !== null) return jobSubject(base, weapon.jobType);
  if (weapon.goodType !== null) return goodSubject(base, weapon.goodType);
  return { text: weaponLabel(weapon), entry: null };
}

/** The weapon rows a player meets, each id once and fists last: a nameless hero's is left out, a catapult's
 *  is its vehicle's. */
function weaponRows(base: KnowledgeBase): readonly KnowledgeWeapon[] {
  const siege = new Set(base.vehicles.map((vehicle) => vehicle.jobType));
  const rows = new Map<string, KnowledgeWeapon>();
  for (const { typeId } of base.tribes) {
    for (const weapon of weaponsOf(base, typeId)) {
      const met = weapon.usable && (!isHeroWeapon(weapon) || isNamedHeroWeapon(weapon));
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

const weaponGroup = (weapon: KnowledgeWeapon): DifferenceGroup =>
  isHeroWeapon(weapon) ? 'heroes' : 'weapons';

/** The nations `row` sets off the standard. */
const offStandard = (row: NationDifference): readonly number[] =>
  [...row.values.keys()].filter((tribe) => verdictOf(row, tribe) !== 'same');

/** The blow at a bare man, with the other targets it changes on folded under it; a target some nation
 *  differs on while its bare blow is the standard one keeps a row of its own. */
function damageDifferences(base: KnowledgeBase, weapon: KnowledgeWeapon): readonly NationDifference[] {
  const text = copy().rows;
  const rows = weaponTableTargets(base).flatMap((target) => {
    const name = armourSubject(base, target).text;
    return differencesOf(base, {
      group: weaponGroup(weapon),
      label: isBareTarget(target) ? text.bareDamage : formatMessage(text.damage, { target: name }),
      subjects: [weaponSubject(base, weapon)],
      relative: true,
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
      group: weaponGroup(weapon),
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
  const relative = { relative: true };
  const shieldless = (tribe: number): string =>
    rowOf(base, tribe, weapon)?.arrowBlockPct == null ? copy().notes.noShield : '';
  return [
    ...damageDifferences(base, weapon),
    ...stat(text.blowsPerAttack, 'higher', (row) => row.blows, numberText, relative),
    ...stat(text.cadence, 'lower', clipSeconds, preciseSecondsText, relative),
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
    // No weight slows a hero.
    ...(isHeroWeapon(weapon) ? [] : stat(text.weight, 'lower', (row) => row.weight, numberText, relative)),
    ...stat(text.shieldArrows, 'higher', (row) => row.arrowBlockPct ?? 0, pctText, { note: shieldless }),
    ...stat(text.shieldCut, 'higher', (row) => PERCENT - (row.damageTakenPct ?? PERCENT), pctText),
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
      write: modifierText,
    }),
  hitpointsPct: (base, vehicle) =>
    differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.vehicleHealth,
      subjects: [vehicleSubject(vehicle)],
      relative: true,
      standard: vehicle.hitpoints,
      read: (tribe) => vehicle.tribes[tribe]?.hitpoints ?? vehicle.hitpoints,
      write: wholeText,
    }),
  passengerSlots: (base, vehicle) =>
    differencesOf(base, {
      group: 'vehicles',
      label: copy().rows.vehicleSeats,
      subjects: [vehicleSubject(vehicle)],
      relative: true,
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
      relative: true,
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
    relative = false,
  ): readonly NationDifference[] =>
    differencesOf(base, {
      group: 'vehicles',
      label,
      subjects: own,
      basis: formatMessage(copy().basis, { name: common.name }),
      relative,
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
      modifierText,
    ),
    ...stat(text.rows.vehicleHealth, common.hitpoints, (engine) => engine.hitpoints, wholeText, true),
    ...stat(text.rows.shotDamage, PERCENT, (engine) => engine.shotDamagePct ?? PERCENT, modifierText),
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
