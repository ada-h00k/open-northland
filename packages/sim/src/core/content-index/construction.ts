import type { BuildingType, ContentSet } from '@open-northland/data';
import type { GoodsLine } from '../../components/economy/infrastructure.js';
import { byKey } from './by-key.js';
import { buildLook, type LookTables, looksBelow } from './looks.js';

type Bill = readonly GoodsLine[];

/** The from-scratch bill of each building type, by type id. */
export type BillsByType = ReadonlyMap<number, Bill>;

/** What houses cost, by look id. */
export interface LookBills {
  /**
   * The from-scratch bill a newly placed site must be delivered. A leveled house sums every tier's own
   * `construction` up to and including its own, so placing tier N costs tier 1 plus N-1 upgrades. The
   * per-tier costs and the `upgradeTarget` chain are extracted; the merge is authored, because the original
   * only ever places a chain's base tier.
   */
  readonly construction: readonly Bill[];
  /** By target type, the bill of upgrading straight to each tier above: the raised tiers' own
   *  `construction` merged. Jumping several tiers in one order is authored; the original raises one per
   *  order. */
  readonly upgrades: readonly ReadonlyMap<number, Bill>[];
}

/** What a house of each look costs: its tiers below as {@link looksBelow} finds them, its tiers above as
 *  its upgrade line raises it. */
export function lookBills(content: ContentSet, looks: LookTables): LookBills {
  const tierCost = tierCosts(content.buildings);
  const lowerTiers = lowerTiersOf(content.buildings);
  return {
    construction: looks.byId.map((look) => {
      const lower = lowerTiers(look.typeId);
      const below = looksBelow(looks, look, lower);
      return mergedBill([
        look.construction,
        ...lower.map((typeId, tier) => below[tier]?.construction ?? tierCost(typeId)),
      ]);
    }),
    upgrades: looks.byId.map((look) => {
      const line = [...(looks.upgradeLines[look.id] ?? [])];
      const costs = line.map(([, raised]) => raised.construction);
      return new Map(line.map(([tier], i) => [tier, mergedBill(costs.slice(0, i + 1))]));
    }),
  };
}

/** The from-scratch bill each type's looks share where they state no cost of their own. */
export function sharedBills(buildings: readonly BuildingType[]): BillsByType {
  const tierCost = tierCosts(buildings);
  const lowerTiers = lowerTiersOf(buildings);
  return new Map(
    buildings.map(({ typeId }) => [typeId, mergedBill([typeId, ...lowerTiers(typeId)].map(tierCost))]),
  );
}

/** Each type's bill as `nation` builds it: its default look's in `bills`, else `shared`'s for a type the
 *  nation builds no look of. */
export function nationBills(
  looks: LookTables,
  bills: LookBills,
  shared: BillsByType,
  nation: number,
): BillsByType {
  return new Map(
    [...shared].map(([typeId, bill]) => {
      const look = buildLook(looks, nation, typeId);
      return [typeId, (look === undefined ? undefined : bills.construction[look.id]) ?? bill];
    }),
  );
}

/** One bill as it stands; several merged per goodType, sorted ascending. */
function mergedBill(bills: readonly Bill[]): Bill {
  const [first, ...rest] = bills;
  if (first === undefined || rest.length === 0) return first ?? [];
  const merged = new Map<number, number>();
  for (const bill of bills) {
    for (const line of bill) merged.set(line.goodType, (merged.get(line.goodType) ?? 0) + line.amount);
  }
  return [...merged].sort((x, y) => x[0] - y[0]).map(([goodType, amount]) => ({ goodType, amount }));
}

/** Each type's own `construction`, first-wins per typeId as every other read of a building type. */
function tierCosts(buildings: readonly BuildingType[]): (typeId: number) => Bill {
  const byType = byKey(buildings, (b) => b.typeId);
  return (typeId) => byType.get(typeId)?.construction ?? [];
}

/** The tiers below a type in its upgrade chain, nearest first. First-wins on a type two others upgrade
 *  into; the visited set keeps a malformed content cycle (a→b→a) from hanging the walk. */
function lowerTiersOf(buildings: readonly BuildingType[]): (typeId: number) => number[] {
  const prev = new Map<number, number>();
  for (const b of buildings) {
    if (b.upgradeTarget !== undefined && !prev.has(b.upgradeTarget)) prev.set(b.upgradeTarget, b.typeId);
  }
  return (typeId) => {
    const tiers: number[] = [];
    const visited = new Set([typeId]);
    for (let at = prev.get(typeId); at !== undefined && !visited.has(at); at = prev.get(at)) {
      visited.add(at);
      tiers.push(at);
    }
    return tiers;
  };
}
