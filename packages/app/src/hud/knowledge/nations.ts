import type { EntryRef, KnowledgeBase, KnowledgeTribe } from '@open-northland/world-view/knowledge/model';

type PermissionTable = 'good' | 'house';

/** By permission table, the nations each scoped type is kept to. A type every nation admits is not
 *  scoped, nor is one none admits: that is a map's handout, not a nation's. */
type NationScopes = Readonly<Record<PermissionTable, ReadonlyMap<number, ReadonlySet<number>>>>;

const scopesByBase = new WeakMap<KnowledgeBase, NationScopes>();

function scopesOf(base: KnowledgeBase): NationScopes {
  const known = scopesByBase.get(base);
  if (known !== undefined) return known;
  const playable = new Set(base.tribes.map((tribe) => tribe.typeId));
  const nations = base.content.tribes.filter((tribe) => playable.has(tribe.typeId));
  const scoped = (table: PermissionTable, typeIds: readonly number[]): Map<number, ReadonlySet<number>> => {
    const out = new Map<number, ReadonlySet<number>>();
    for (const typeId of typeIds) {
      const admitting = nations.filter((nation) => nation.permissions?.[table].includes(typeId) ?? true);
      if (admitting.length > 0 && admitting.length < nations.length) {
        out.set(typeId, new Set(admitting.map((nation) => nation.typeId)));
      }
    }
    return out;
  };
  const goods = base.goods.map((good) => good.typeId);
  const houses = base.buildings.map((building) => building.typeId);
  const scopes: NationScopes = { good: scoped('good', goods), house: scoped('house', houses) };
  scopesByBase.set(base, scopes);
  return scopes;
}

/** The permission rows an entry stands on: a vehicle is both its good and its yard, which share its id. */
function permissionRows(base: KnowledgeBase, ref: EntryRef): readonly (readonly [PermissionTable, number])[] {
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

/** {@link nationHas} for a good by type; a type the reference does not show is never scoped. */
export function nationHasGood(base: KnowledgeBase, goodType: number, tribe: number): boolean {
  const good = base.goodByType.get(goodType);
  return good === undefined || nationHas(base, { kind: 'good', id: good.id }, tribe);
}
