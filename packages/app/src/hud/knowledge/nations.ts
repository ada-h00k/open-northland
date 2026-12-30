import type { TribeType } from '@open-northland/data';
import { systems } from '@open-northland/sim';
import type {
  EntryRef,
  KnowledgeBase,
  KnowledgeBuilding,
  KnowledgeTribe,
} from '@open-northland/world-view/knowledge/model';

type PermissionTable = 'good' | 'house' | 'job';

/** By permission table, the nations each scoped type is kept to. A type every nation admits is not
 *  scoped, nor is one none admits: that is a map's handout, not a nation's. */
type NationScopes = Readonly<Record<PermissionTable, ReadonlyMap<number, ReadonlySet<number>>>>;

const scopesByBase = new WeakMap<KnowledgeBase, NationScopes>();

function scopesOf(base: KnowledgeBase): NationScopes {
  const known = scopesByBase.get(base);
  if (known !== undefined) return known;
  const playable = new Set(base.tribes.map((tribe) => tribe.typeId));
  const nations = base.content.tribes.filter((tribe) => playable.has(tribe.typeId));
  const admits = (nation: TribeType, table: PermissionTable, typeId: number): boolean =>
    nation.permissions?.[table].includes(typeId) ?? true;
  /** A permitted trade that works in a house alone, and that no house of the nation employs, is one its people
   *  can never take up. */
  const employs = (nation: TribeType, jobType: number): boolean => {
    if (!systems.jobNeedsWorkHouse(base.content, jobType)) return true;
    const houses = base.content.buildings.filter((house) =>
      house.workers.some((slot) => slot.jobType === jobType),
    );
    return houses.length === 0 || houses.some((house) => admits(nation, 'house', house.typeId));
  };
  const scoped = (table: PermissionTable, typeIds: readonly number[]): Map<number, ReadonlySet<number>> => {
    const out = new Map<number, ReadonlySet<number>>();
    for (const typeId of typeIds) {
      const admitting = nations.filter(
        (nation) => admits(nation, table, typeId) && (table !== 'job' || employs(nation, typeId)),
      );
      if (admitting.length > 0 && admitting.length < nations.length) {
        out.set(typeId, new Set(admitting.map((nation) => nation.typeId)));
      }
    }
    return out;
  };
  const goods = base.goods.map((good) => good.typeId);
  const houses = base.buildings.map((building) => building.typeId);
  const jobs = base.jobs.map((job) => job.typeId);
  const scopes: NationScopes = {
    good: scoped('good', goods),
    house: scoped('house', houses),
    job: scoped('job', jobs),
  };
  scopesByBase.set(base, scopes);
  return scopes;
}

/** The permission rows an entry stands on: a vehicle is both its good and its yard, which share its id. */
function permissionRows(base: KnowledgeBase, ref: EntryRef): readonly (readonly [PermissionTable, number])[] {
  if (ref.kind === 'job') {
    const job = base.jobById.get(ref.id);
    return job === undefined ? [] : [['job', job.typeId]];
  }
  const vehicle = ref.kind === 'vehicle' || base.vehicles.some((row) => row.id === ref.id);
  if (!vehicle && ref.kind !== 'good' && ref.kind !== 'building') return [];
  const good = vehicle || ref.kind === 'good' ? base.goodById.get(ref.id) : undefined;
  const house = vehicle || ref.kind === 'building' ? base.buildingById.get(ref.id) : undefined;
  return [
    ...(good === undefined ? [] : [['good', good.typeId] as const]),
    ...(house === undefined ? [] : [['house', house.typeId] as const]),
  ];
}

/** The nations whose permissions admit the entry, when some nation's refuse it; null when every one may
 *  have it. */
export function entryNations(base: KnowledgeBase, ref: EntryRef): readonly KnowledgeTribe[] | null {
  const scopes = scopesOf(base);
  const kept = permissionRows(base, ref).flatMap(([table, typeId]) => scopes[table].get(typeId) ?? []);
  if (kept.length === 0) return null;
  return base.tribes.filter((tribe) => kept.every((nations) => nations.has(tribe.typeId)));
}

/** Whether `tribe` may have the entry, so the reference lists it while that nation is picked. */
export function nationHas(base: KnowledgeBase, ref: EntryRef, tribe: number): boolean {
  return entryNations(base, ref)?.some((nation) => nation.typeId === tribe) ?? true;
}

/** Whether `tribe` may have the house. */
const mayBuild = (base: KnowledgeBase, house: KnowledgeBuilding, tribe: number): boolean =>
  nationHas(base, { kind: 'building', id: house.id }, tribe);

/** The `rows` whose house `tribe` may have. Only where it may have none do other nations' houses answer. */
export function ownHouses<Row>(
  base: KnowledgeBase,
  rows: readonly Row[],
  houseOf: (row: Row) => KnowledgeBuilding,
  tribe: number,
): readonly Row[] {
  const own = rows.filter((row) => mayBuild(base, houseOf(row), tribe));
  return own.length > 0 ? own : rows;
}

/** The nation whose look of `house` a page tells of while `tribe` is picked: `tribe` itself, else the first one
 *  that builds the house. */
export function builderOf(base: KnowledgeBase, house: KnowledgeBuilding, tribe: number): number {
  if (mayBuild(base, house, tribe)) return tribe;
  const builder = base.tribes.find(({ typeId }) => mayBuild(base, house, typeId) && house.houses.has(typeId));
  return builder?.typeId ?? tribe;
}

/** {@link nationHas} for a good by type; a type the reference does not show is never scoped. */
export function nationHasGood(base: KnowledgeBase, goodType: number, tribe: number): boolean {
  const good = base.goodByType.get(goodType);
  return good === undefined || nationHas(base, { kind: 'good', id: good.id }, tribe);
}

/** Something only some nations have, with the nations that have it. */
export interface ScopedEntry {
  readonly ref: EntryRef;
  readonly nations: readonly KnowledgeTribe[];
}

/** The goods only a house's own work counts in, which nobody makes to have: the charge of a pyramid and the
 *  animal a hunters' hut dresses. */
const workingGoods = (base: KnowledgeBase): ReadonlySet<number | undefined> =>
  new Set(base.content.buildings.flatMap(({ sandstorm, game }) => [sandstorm?.chargeGood, game?.good]));

/** Every good, vehicle, house and trade kept to some nations; a vehicle's good and yard are the vehicle. */
function scopedEntries(base: KnowledgeBase): readonly ScopedEntry[] {
  const vehicles = new Set(base.vehicles.map((vehicle) => vehicle.id));
  const working = workingGoods(base);
  const refs: readonly EntryRef[] = [
    ...base.goods.flatMap(({ id, typeId }) =>
      vehicles.has(id) || working.has(typeId) ? [] : [{ kind: 'good', id } as const],
    ),
    ...base.vehicles.map(({ id }) => ({ kind: 'vehicle', id }) as const),
    ...base.buildings.flatMap(({ id }) => (vehicles.has(id) ? [] : [{ kind: 'building', id } as const])),
    ...base.jobs.map(({ id }) => ({ kind: 'job', id }) as const),
  ];
  return refs.flatMap((ref) => {
    const nations = entryNations(base, ref);
    return nations === null ? [] : [{ ref, nations }];
  });
}

const isCommon = (base: KnowledgeBase, { nations }: ScopedEntry): boolean =>
  nations.length * 2 > base.tribes.length;

const holds = ({ nations }: ScopedEntry, tribe: number): boolean =>
  nations.some((nation) => nation.typeId === tribe);

/** The goods the original game lacks that every nation makes. */
const NEW_FOR_ALL: readonly string[] = ['parchment'];

/** What a settlement eats, drinks and breeds, then what a soldier carries; a good not named here follows. */
const GOODS_IN_ORDER: readonly string[] = [
  'mead',
  'beer',
  'spice',
  'goats',
  'camels',
  'throwing_axe',
  'javelin',
  'crossbow',
  'potion_berserker',
  'poison',
  'greek_fire',
  'balm_heal',
];

const goodRank = ({ ref }: ScopedEntry): number => {
  const place = GOODS_IN_ORDER.indexOf(ref.id);
  return place === -1 ? GOODS_IN_ORDER.length : place;
};

/** The goods that tell the nations apart, then the new ones they all share. */
export function nationGoods(base: KnowledgeBase): readonly ScopedEntry[] {
  return [
    ...scopedEntries(base)
      .filter((entry) => entry.ref.kind === 'good')
      .sort((a, b) => goodRank(a) - goodRank(b)),
    ...NEW_FOR_ALL.flatMap((id) =>
      base.goodById.has(id) && entryNations(base, { kind: 'good', id }) === null
        ? [{ ref: { kind: 'good', id } as const, nations: base.tribes }]
        : [],
    ),
  ];
}

/** `entries` with each house followed by the trades that work in it and the goods it makes. */
function byHouse(base: KnowledgeBase, entries: readonly ScopedEntry[]): readonly ScopedEntry[] {
  const chains = entries.flatMap((entry) => {
    const house = entry.ref.kind === 'building' ? base.buildingById.get(entry.ref.id) : undefined;
    if (house === undefined) return [];
    const worksIn = ({ ref }: ScopedEntry): boolean =>
      ref.kind === 'job' && house.workers.some((slot) => slot.jobType === base.jobById.get(ref.id)?.typeId);
    const madeIn = ({ ref }: ScopedEntry): boolean =>
      ref.kind === 'good' && house.produces.includes(base.goodById.get(ref.id)?.typeId ?? -1);
    return [entry, ...entries.filter(worksIn), ...entries.filter(madeIn)];
  });
  return [...new Set([...chains, ...entries])];
}

/** The houses, trades and vehicles that not every nation has. */
export const scopedWorks = (base: KnowledgeBase): readonly ScopedEntry[] =>
  byHouse(base, scopedEntries(base)).filter((entry) => entry.ref.kind !== 'good');

export interface NationHoldings {
  readonly goods: readonly ScopedEntry[];
  /** What else `tribe` has and most nations do not. */
  readonly own: readonly ScopedEntry[];
  /** What most nations have and it does not. */
  readonly lacks: readonly ScopedEntry[];
}

export function nationHoldings(base: KnowledgeBase, tribe: number): NationHoldings {
  return {
    goods: nationGoods(base).filter((entry) => holds(entry, tribe)),
    own: scopedWorks(base).filter((entry) => holds(entry, tribe) && !isCommon(base, entry)),
    lacks: byHouse(base, scopedEntries(base)).filter(
      (entry) => isCommon(base, entry) && !holds(entry, tribe),
    ),
  };
}
