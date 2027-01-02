import {
  isSoldierJob,
  JOB_HERO_UNARMED,
  JOB_HEROINE_BOW,
  JOB_HUNTER,
  JOB_SOLDIER_UNARMED,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import { messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type {
  EntryRef,
  KnowledgeAnimal,
  KnowledgeBase,
  KnowledgeBuilding,
  KnowledgeGood,
  KnowledgeJob,
  KnowledgeStatus,
  KnowledgeTech,
  KnowledgeVehicle,
  KnowledgeWeapon,
} from '@open-northland/world-view/knowledge/model';
import { rawCost, treeRecipe } from './chains.js';
import { isCatapult, shownWeapons, weaponsOf } from './combat.js';
import { nationHas, nationHasGood } from './nations.js';

export type EntryCategory =
  'goods' | 'arms' | 'buildings' | 'wonders' | 'jobs' | 'vehicles' | 'animals' | 'tribes';

export type EntryFamily =
  'good' | 'weapon' | 'armour' | 'building' | 'wonder' | 'job' | 'vehicle' | 'animal' | 'tribe';

export interface EntryPlace {
  readonly category: EntryCategory;
  readonly family: EntryFamily;
  /** The entry a link lands on: a vehicle's good and yard open the vehicle. */
  readonly entry: EntryRef;
}

export const ENTRY_CATEGORIES: readonly EntryCategory[] = [
  'goods',
  'arms',
  'buildings',
  'wonders',
  'jobs',
  'vehicles',
  'animals',
  'tribes',
];

const armsIndexes = new WeakMap<KnowledgeBase, ReadonlySet<number>>();

/** The goods a soldier fights in: every armour's and every hand weapon's. A catapult's row names its stone. */
function armsGoods(base: KnowledgeBase): ReadonlySet<number> {
  const known = armsIndexes.get(base);
  if (known !== undefined) return known;
  const types = new Set<number>();
  for (const armor of base.armor) if (armor.goodType !== null) types.add(armor.goodType);
  for (const rows of base.weapons.values()) {
    for (const weapon of rows) {
      if (weapon.goodType !== null && !isCatapult(weapon)) types.add(weapon.goodType);
    }
  }
  armsIndexes.set(base, types);
  return types;
}

const isArmsGood = (base: KnowledgeBase, good: KnowledgeGood): boolean => armsGoods(base).has(good.typeId);

const isVehicleId = (base: KnowledgeBase, id: string): boolean => base.vehicles.some((v) => v.id === id);

/** The category and page an entry belongs to. */
export function placeOf(base: KnowledgeBase, ref: EntryRef): EntryPlace {
  const vehicle = (id: string): EntryPlace => ({
    category: 'vehicles',
    family: 'vehicle',
    entry: { kind: 'vehicle', id },
  });
  switch (ref.kind) {
    case 'good': {
      if (isVehicleId(base, ref.id)) return vehicle(ref.id);
      const good = base.goodById.get(ref.id);
      if (good === undefined || !isArmsGood(base, good)) {
        return { category: 'goods', family: 'good', entry: ref };
      }
      const armour = base.armor.some((a) => a.goodType === good.typeId);
      return { category: 'arms', family: armour ? 'armour' : 'weapon', entry: ref };
    }
    case 'building': {
      const kind = base.buildingById.get(ref.id)?.kind;
      if (kind === 'vehicle') return vehicle(ref.id);
      return kind === 'wonder'
        ? { category: 'wonders', family: 'wonder', entry: ref }
        : { category: 'buildings', family: 'building', entry: ref };
    }
    case 'job': {
      const job = base.jobById.get(ref.id);
      const soldier = base.jobByType.get(JOB_SOLDIER_UNARMED);
      const entry = job !== undefined && soldier !== undefined && jobFamily(job) === 'soldier';
      return {
        category: 'jobs',
        family: 'job',
        entry: entry ? { kind: 'job', id: soldier.id } : ref,
      };
    }
    case 'vehicle':
      return vehicle(ref.id);
    case 'animal':
      return { category: 'animals', family: 'animal', entry: ref };
    case 'tribe':
      return { category: 'tribes', family: 'tribe', entry: ref };
  }
}

/** The Zawody list: the trades and one soldier. The classes a weapon gives are that weapon's business, and
 *  a hero or a woman has no trade to look up. */
export function listedJobs(base: KnowledgeBase): readonly KnowledgeJob[] {
  return base.jobs.filter((job) =>
    jobFamily(job) === 'trade' ? job.typeId !== JOB_WOMAN : job.typeId === JOB_SOLDIER_UNARMED,
  );
}

/** A job's name in the reference: every fighter class reads as the one soldier. */
export const shownJobName = (job: KnowledgeJob): string =>
  job.typeId === JOB_SOLDIER_UNARMED ? messages().knowledge.entry.job.soldier : job.name;

export interface CategoryRow {
  readonly entry: EntryRef;
  readonly name: string;
}

/** A category's rows `tribe` may have, unsorted; the view sorts by the reader's locale. */
export function categoryRows(
  base: KnowledgeBase,
  category: EntryCategory,
  tribe: number,
): readonly CategoryRow[] {
  return everyCategoryRow(base, category).filter((row) => nationHas(base, row.entry, tribe));
}

function everyCategoryRow(base: KnowledgeBase, category: EntryCategory): readonly CategoryRow[] {
  const goods = (kept: (good: KnowledgeGood) => boolean): readonly CategoryRow[] =>
    base.goods.filter(kept).map((g) => ({ entry: { kind: 'good', id: g.id }, name: g.name }));
  const buildings = (kept: (building: KnowledgeBuilding) => boolean): readonly CategoryRow[] =>
    base.buildings.filter(kept).map((b) => ({ entry: { kind: 'building', id: b.id }, name: b.name }));
  switch (category) {
    case 'goods':
      return goods((g) => !isArmsGood(base, g) && !isVehicleId(base, g.id));
    case 'arms':
      return goods((g) => isArmsGood(base, g));
    case 'buildings':
      return buildings((b) => b.kind !== 'vehicle' && b.kind !== 'wonder');
    case 'wonders':
      return buildings((b) => b.kind === 'wonder');
    case 'jobs':
      return listedJobs(base).map((j) => ({ entry: { kind: 'job', id: j.id }, name: shownJobName(j) }));
    case 'vehicles':
      return base.vehicles.map((v) => ({ entry: { kind: 'vehicle', id: v.id }, name: v.name }));
    case 'animals':
      return base.animals.map((a) => ({ entry: { kind: 'animal', id: String(a.tribe) }, name: a.name }));
    case 'tribes':
      return base.tribes.map((t) => ({ entry: { kind: 'tribe', id: String(t.typeId) }, name: t.name }));
  }
}

export type GoodBlock = 'status' | 'effect' | 'obtain' | 'uses' | 'cost' | 'links' | 'origin';

export function goodBlocks(good: KnowledgeGood, shows: { readonly cost: boolean }): readonly GoodBlock[] {
  const effect = good.equip !== null || good.meal !== null;
  return [
    'status',
    ...(effect ? (['effect'] as const) : []),
    'obtain',
    'uses',
    ...(shows.cost ? (['cost'] as const) : []),
    'links',
    'origin',
  ];
}

/** Whether the raw cost tells more than the first recipe: with one step it would repeat the bill. */
export function rawCostAddsSteps(base: KnowledgeBase, good: KnowledgeGood, tribe: number): boolean {
  const raw = rawCost(base, good.typeId, tribe);
  if (raw.has(good.typeId)) return false;
  const bill = treeRecipe(base, good.typeId, tribe)?.inputs;
  if (bill === undefined || good.vehicleHouse !== null) return raw.size > 0;
  return bill.length !== raw.size || bill.some((input) => raw.get(input.goodType) !== input.amount);
}

export type BuildingBlock =
  | 'blessing'
  | 'status'
  | 'output'
  | 'capacity'
  | 'teaches'
  | 'coinDrill'
  | 'workers'
  | 'build'
  | 'materials'
  | 'discover'
  | 'levels'
  | 'health'
  | 'links'
  | 'origin';

export function buildingBlocks(
  building: KnowledgeBuilding,
  shows: {
    readonly blessing: boolean;
    readonly capacity: boolean;
    readonly teaches: boolean;
    readonly coinDrill: boolean;
    readonly levels: boolean;
  },
): readonly BuildingBlock[] {
  return [
    'status',
    ...(shows.blessing ? (['blessing'] as const) : []),
    ...(building.recipes.length > 0 ? (['output'] as const) : []),
    ...(shows.capacity ? (['capacity'] as const) : []),
    ...(shows.teaches ? (['teaches'] as const) : []),
    ...(shows.coinDrill ? (['coinDrill'] as const) : []),
    ...(building.workers.length > 0 ? (['workers'] as const) : []),
    'build',
    'materials',
    ...(building.tech.size === 0 ? [] : (['discover'] as const)),
    ...(shows.levels ? (['levels'] as const) : []),
    'health',
    'links',
    'origin',
  ];
}

export interface BuildingCapacity {
  /** What each shelf holds when a storehouse shelves its goods alike. */
  readonly store: { readonly perGood: number; readonly goods: number } | null;
  /** The food a home keeps, off its first shelf. */
  readonly larder: number | null;
  readonly families: number;
  /** The families furniture adds to {@link families}. */
  readonly furnishedFamilies: number;
  readonly pupils: number;
}

export function buildingCapacity(building: KnowledgeBuilding): BuildingCapacity {
  const shelf = building.stock[0];
  const uniform = shelf !== undefined && building.stock.every((s) => s.capacity === shelf.capacity);
  const home = building.homeSize > 0;
  const stores = building.kind === 'storage' || building.kind === 'tower' || building.kind === 'training';
  return {
    store: stores && uniform ? { perGood: shelf.capacity, goods: building.stock.length } : null,
    larder: home ? (shelf?.capacity ?? null) : null,
    families: building.homeSize,
    furnishedFamilies: building.furnishedFamilies,
    pupils: building.schoolSize,
  };
}

export const capacityShows = (capacity: BuildingCapacity): boolean =>
  capacity.store !== null || capacity.larder !== null || capacity.families > 0 || capacity.pupils > 0;

/** What a school of `tribe` teaches: the goods it holds a course in and the trades those courses and lesson
 *  rows give, of those the nation may have. */
export function schoolCourses(
  base: KnowledgeBase,
  tribe: number,
): {
  readonly jobs: readonly KnowledgeJob[];
  readonly goods: readonly KnowledgeGood[];
} {
  const goods = base.goods.filter(
    (good) =>
      nationHasGood(base, good.typeId, tribe) &&
      systems.schoolCoursePoints(base.content, tribe, 'good', good.typeId, null) !== undefined,
  );
  const trades = new Set(
    goods.map((good) => systems.schoolMethodJob(base.content, tribe, good.typeId, null)),
  );
  return {
    jobs: base.jobs.filter(
      (job) =>
        trades.has(job.typeId) ||
        (job.requirements.some((r) => r.route === 'train') &&
          nationHas(base, { kind: 'job', id: job.id }, tribe)),
    ),
    goods,
  };
}

/** The house a building upgrades from. */
export const previousLevel = (
  base: KnowledgeBase,
  building: KnowledgeBuilding,
): KnowledgeBuilding | undefined => base.buildings.find((b) => b.upgradeTarget === building.typeId);

/** The whole upgrade line a building stands on, lowest first; a house with no line is its own. */
export function levelChain(base: KnowledgeBase, building: KnowledgeBuilding): readonly KnowledgeBuilding[] {
  const seen = new Set<number>([building.typeId]);
  const line = [building];
  for (let below = previousLevel(base, building); below !== undefined; below = previousLevel(base, below)) {
    if (seen.has(below.typeId)) break;
    seen.add(below.typeId);
    line.unshift(below);
  }
  let top: KnowledgeBuilding = building;
  while (top.upgradeTarget !== null) {
    const next = base.buildingByType.get(top.upgradeTarget);
    if (next === undefined || seen.has(next.typeId)) break;
    seen.add(next.typeId);
    line.push(next);
    top = next;
  }
  return line;
}

/** The discoveries a house still waits for in the seat's settlement, and the houses that would open it
 *  instead; none for a house that is not locked. */
export function missingTech(
  base: Pick<KnowledgeBase, 'goodByType'>,
  tech: KnowledgeTech,
  status: KnowledgeStatus,
): KnowledgeTech {
  if (status.kind !== 'locked') return { jobs: [], goods: [], works: [], houses: [] };
  // A discovery list names a meal by its dish.
  const goods = new Set(status.goods.map((id) => base.goodByType.get(id)?.typeId ?? id));
  return {
    jobs: tech.jobs.filter(({ id }) => status.jobs.includes(id)),
    goods: tech.goods.filter(({ id }) => goods.has(id)),
    works: status.lacksWorks ? tech.works : [],
    houses: tech.houses.filter(({ house }) => status.houses.some(({ id }) => id === house)),
  };
}

/** The discoveries `tech` asks for: a house that opens the building instead is none. */
export const techSize = (tech: KnowledgeTech): number =>
  tech.jobs.length + tech.goods.length + tech.works.length;

export type JobFamily = 'hero' | 'soldier' | 'trade';

export function jobFamily(job: Pick<KnowledgeJob, 'typeId'>): JobFamily {
  if (job.typeId >= JOB_HERO_UNARMED && job.typeId <= JOB_HEROINE_BOW) return 'hero';
  return isSoldierJob(job.typeId) ? 'soldier' : 'trade';
}

export type JobBlock = 'arms' | 'does' | 'worksIn' | 'weapon' | 'learn' | 'train' | 'leadsTo' | 'links';

/** A hero is found, never taught, so his page has no way to learn it and leads nowhere. */
export function jobBlocks(family: JobFamily, shows: { readonly does: boolean }): readonly JobBlock[] {
  if (family === 'hero') return ['weapon', 'links'];
  if (family === 'soldier') return ['arms', 'train', 'links'];
  return [...(shows.does ? (['does'] as const) : []), 'worksIn', 'learn', 'leadsTo', 'links'];
}

/** The trades this one's practice opens. A hero's requirement counts a fight, not a career. */
export const jobsLedTo = (base: KnowledgeBase, job: KnowledgeJob): readonly KnowledgeJob[] =>
  base.jobs.filter(
    (next) =>
      jobFamily(next) !== 'hero' &&
      next.requirements.some((r) => r.route === 'need' && r.fromJobs.includes(job.typeId)),
  );

/** The row a job fights with for `tribe`. */
export const jobWeapon = (
  base: KnowledgeBase,
  job: Pick<KnowledgeJob, 'typeId'>,
  tribe: number,
): KnowledgeWeapon | undefined => weaponsOf(base, tribe).find((w) => w.jobType === job.typeId);

export type VehicleBlock = 'status' | 'purpose' | 'numbers' | 'build' | 'links' | 'origin';

export const VEHICLE_BLOCKS: readonly VehicleBlock[] = [
  'status',
  'purpose',
  'numbers',
  'build',
  'links',
  'origin',
];

/** The vehicle's numbers worth a row: a zero says only that it lacks the thing. */
export const vehicleHolds = (
  vehicle: KnowledgeVehicle,
): { readonly cargo: boolean; readonly passengers: boolean } => ({
  cargo: vehicle.stockSlots > 0,
  passengers: vehicle.passengerSlots > 0,
});

/** The weapon a vehicle fires, if any, at the damage its own shot lands. */
export function vehicleWeapon(
  base: KnowledgeBase,
  vehicle: KnowledgeVehicle,
  tribe: number,
): KnowledgeWeapon | undefined {
  const row = weaponsOf(base, tribe).find((w) => w.jobType === vehicle.jobType);
  return row === undefined
    ? undefined
    : { ...row, damage: systems.shotDamage(row.damage, vehicle.shotDamagePct ?? undefined) };
}

export type AnimalBlock = 'yields' | 'facts' | 'film' | 'hunt' | 'attack' | 'links';

export const animalBlocks = (animal: KnowledgeAnimal): readonly AnimalBlock[] => [
  ...(animal.carcass.length > 0 ? (['yields'] as const) : []),
  'facts',
  'film',
  'hunt',
  ...(animal.weapon === null ? [] : (['attack'] as const)),
  'links',
];

/** The hunter's weapon leads an animal's hunting table, the rest fold under it. */
export function huntWeapons(
  base: KnowledgeBase,
  tribe: number,
): { readonly hunter: KnowledgeWeapon | undefined; readonly rest: readonly KnowledgeWeapon[] } {
  return {
    hunter: weaponsOf(base, tribe).find((w) => w.jobType === JOB_HUNTER),
    rest: tribeWeapons(base, tribe),
  };
}

/** The vehicle `tribe` builds whose crew fires as `jobType`. */
export const engineOf = (
  base: KnowledgeBase,
  jobType: number | null,
  tribe: number,
): KnowledgeVehicle | undefined =>
  base.vehicles.find(
    (vehicle) => vehicle.jobType === jobType && nationHas(base, { kind: 'vehicle', id: vehicle.id }, tribe),
  );

/** A tribe's weapons in table order: the catapult is a vehicle's shot, so it closes the list at the damage
 *  of the engine the tribe builds. */
export function tribeWeapons(base: KnowledgeBase, tribe: number): readonly KnowledgeWeapon[] {
  const rows = shownWeapons(base, tribe);
  const shots = rows.filter(isCatapult).map((row) => {
    const engine = engineOf(base, row.jobType, tribe);
    return (engine === undefined ? undefined : vehicleWeapon(base, engine, tribe)) ?? row;
  });
  return [...rows.filter((w) => !isCatapult(w)), ...shots];
}

/** A weapon's name in a table; the catapult's row names its stone as the good, so it takes its engine's. */
export function weaponName(base: KnowledgeBase, weapon: KnowledgeWeapon, tribe: number): string {
  if (isCatapult(weapon)) return engineOf(base, weapon.jobType, tribe)?.name ?? weapon.id;
  return weapon.goodName ?? weapon.jobName ?? weapon.id;
}
