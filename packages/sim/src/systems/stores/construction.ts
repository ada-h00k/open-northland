import type { ContentSet } from '@open-northland/data';
import {
  Building,
  buildingCostFactor,
  type GoodsLine,
  holdsAll,
  Palisade,
  RoadSite,
  STANDARD_RULE_FACTOR,
  Stockpile,
  UnderConstruction,
  Upgrading,
} from '../../components/index.js';
import { type BillsByType, type LookBills, nationBills } from '../../core/content-index/construction.js';
import { contentIndex } from '../../core/content-index.js';
import { type Fixed, fx, ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import type { SupplyTally } from './supply-tally.js';

/**
 * The material cost of raising a building: a plain site carries its house's from-scratch bill, merged over
 * every chain stage for a leveled type, while an {@link Upgrading} building costs the raised tiers' own
 * `construction`, the level difference the source encodes per tier.
 */
export function constructionBillOf(world: World, ctx: ContentContext, site: Entity): readonly GoodsLine[] {
  const solo = world.tryGet(site, Palisade) ?? world.tryGet(site, RoadSite);
  if (solo !== undefined) return solo.construction;
  const upgrading = world.tryGet(site, Upgrading);
  if (upgrading !== undefined) return upgradeBillOf(world, ctx, site, upgrading.target) ?? EMPTY_CONSTRUCTION;
  return houseBillOf(world, ctx, site);
}

/** The from-scratch bill of the house `building` stands as, whatever is being done to it. */
export function houseBillOf(world: World, ctx: ContentContext, building: Entity): readonly GoodsLine[] {
  const b = world.tryGet(building, Building);
  return b === undefined
    ? EMPTY_CONSTRUCTION
    : (chargedBillsOf(world, ctx.content).looks.construction[b.look] ?? EMPTY_CONSTRUCTION);
}

/** The bill of upgrading `building` straight to `target`; undefined where its house has no such tier above. */
export function upgradeBillOf(
  world: World,
  ctx: ContentContext,
  building: Entity,
  target: number,
): readonly GoodsLine[] | undefined {
  const b = world.tryGet(building, Building);
  return b === undefined ? undefined : chargedBillsOf(world, ctx.content).looks.upgrades[b.look]?.get(target);
}

/** The from-scratch bill of each building type as `nation` builds it, what a plan for a house not yet
 *  placed counts with; what the type's looks share without a nation. */
export function nationBillsOf(world: World, content: ContentSet, nation: number | undefined): BillsByType {
  const charged = chargedBillsOf(world, content);
  if (nation === undefined) return charged.shared;
  let bills = charged.byNation.get(nation);
  if (bills === undefined) {
    bills = nationBills(contentIndex(content).looks, charged.looks, charged.shared, nation);
    charged.byNation.set(nation, bills);
  }
  return bills;
}

/** The building bills a world charges, `byNation` filled as nations are asked for. */
interface ChargedBills {
  readonly looks: LookBills;
  readonly shared: BillsByType;
  readonly byNation: Map<number, BillsByType>;
}

/** The charged bills of each content set, per building cost factor. */
const chargedBills = new WeakMap<ContentSet, Map<number, ChargedBills>>();

/**
 * Every building and upgrade bill as `world` charges it: the content's, each line multiplied by the match's
 * building cost factor. Every reader of a building's goods cost goes through here, so the builders, the
 * stores and the computer player plan by the same bill. The factor is a project rule a host picks, not
 * the original's.
 */
function chargedBillsOf(world: World, content: ContentSet): ChargedBills {
  const factor = buildingCostFactor(world);
  let byFactor = chargedBills.get(content);
  if (byFactor === undefined) {
    byFactor = new Map();
    chargedBills.set(content, byFactor);
  }
  let charged = byFactor.get(factor);
  if (charged === undefined) {
    const { lookBills: looks, sharedBills: shared } = contentIndex(content);
    const scale = (bill: readonly GoodsLine[]): readonly GoodsLine[] =>
      factor === STANDARD_RULE_FACTOR ? bill : scaledBill(bill, factor);
    const scaleEach = (bills: BillsByType): BillsByType =>
      new Map([...bills].map(([type, bill]) => [type, scale(bill)]));
    charged = {
      looks: { construction: looks.construction.map(scale), upgrades: looks.upgrades.map(scaleEach) },
      shared: scaleEach(shared),
      byNation: new Map(),
    };
    byFactor.set(factor, charged);
  }
  return charged;
}

/** A fresh copy of `bill` with each line multiplied by `factor`, for a component that holds its own bill
 *  (a wall segment, a road site) and for a HUD showing the charged cost. */
export function scaledBill(bill: readonly GoodsLine[], factor: number): GoodsLine[] {
  return bill.map((line) => ({ ...line, amount: line.amount * factor }));
}

/** A razed standing building gives back each bill line divided by this, rounded up. */
const RAZE_SALVAGE_DIVISOR = 2;

/**
 * The materials a building leaves when it comes down, on top of its hold: half of each line of the
 * standing house's from-scratch bill as the match charges it, rounded up, whether combat razed it or its owner demolished it. A
 * plain site pays its bill only at completion, so its delivered hold is all it leaves; an upgrading house
 * still stands under its site and salvages as its current tier.
 *
 * Source basis: remembered behavior of the original, not confirmed against the running original.
 */
export function razeSalvageOf(world: World, ctx: ContentContext, building: Entity): readonly GoodsLine[] {
  if (world.has(building, UnderConstruction) && !world.has(building, Upgrading)) return EMPTY_CONSTRUCTION;
  return houseBillOf(world, ctx, building).map((line) => ({
    goodType: line.goodType,
    amount: Math.ceil(line.amount / RAZE_SALVAGE_DIVISOR),
  }));
}

const EMPTY_CONSTRUCTION: readonly GoodsLine[] = [];

export function constructionTotalUnits(world: World, ctx: SystemContext, site: Entity): number {
  const bill = constructionBillOf(world, ctx, site);
  let units = 0;
  // Indexed, here and below: a content bill is a frozen list, which a for-of pays an iterator result
  // per line for.
  for (let i = 0; i < bill.length; i++) units += (bill[i] as GoodsLine).amount;
  return units;
}

/**
 * The delivered-material fraction of a construction site, 0..ONE, each line capped at its own need so an
 * over-delivery of one good cannot mask a missing other. This is the material cap on `Building.built`: the
 * ConstructionSystem sets `built = min(labor, this)`.
 */
export function deliveredConstructionFraction(world: World, ctx: SystemContext, site: Entity): Fixed {
  const stock = world.tryGet(site, Stockpile)?.amounts;
  let needed = 0;
  let delivered = 0;
  const bill = constructionBillOf(world, ctx, site);
  for (let i = 0; i < bill.length; i++) {
    const line = bill[i] as GoodsLine;
    needed += line.amount;
    delivered += Math.min(Math.max(stock?.get(line.goodType) ?? 0, 0), line.amount);
  }
  if (needed <= 0) return ONE; // free type - trivially "fully delivered"
  return fx.div(fx.fromInt(delivered), fx.fromInt(needed));
}

/** Whether a site holds every `construction` material in full; a free type is trivially satisfied. */
export function constructionMaterialsPresent(world: World, ctx: SystemContext, site: Entity): boolean {
  return holdsAll(world.tryGet(site, Stockpile)?.amounts, constructionBillOf(world, ctx, site));
}

/**
 * Every `construction` material a site still lacks, each line's shortfall net of the units inbound to
 * it. Ordered least-covered first so a crew spreads over different materials instead of queueing on one,
 * ties broken by ascending goodType so the order never depends on map insertion order.
 */
export function neededConstructionGoods(
  world: World,
  ctx: SystemContext,
  site: Entity,
  supply: SupplyTally,
): ReadonlyArray<{ goodType: number; amount: number }> {
  const stock = world.tryGet(site, Stockpile)?.amounts;
  const shortfalls: Array<{ goodType: number; amount: number; covered: number; need: number }> = [];
  const constructionBill = constructionBillOf(world, ctx, site);
  for (let i = 0; i < constructionBill.length; i++) {
    const line = constructionBill[i] as GoodsLine;
    const held = Math.max(stock?.get(line.goodType) ?? 0, 0);
    const covered = Math.min(held + supply.inboundOf(site, line.goodType), line.amount);
    if (covered >= line.amount) continue;
    shortfalls.push({ goodType: line.goodType, amount: line.amount - covered, covered, need: line.amount });
  }
  shortfalls.sort((a, b) => a.covered * b.need - b.covered * a.need || a.goodType - b.goodType);
  return shortfalls.map(({ goodType, amount }) => ({ goodType, amount }));
}

/** Whether every line of `site`'s bill is on site or on its way under `supply`: nothing is left to fetch. */
export function constructionBillCovered(
  world: World,
  ctx: SystemContext,
  site: Entity,
  supply: SupplyTally,
): boolean {
  const stock = world.tryGet(site, Stockpile)?.amounts;
  const bill = constructionBillOf(world, ctx, site);
  for (let i = 0; i < bill.length; i++) {
    const line = bill[i] as GoodsLine;
    const held = Math.max(stock?.get(line.goodType) ?? 0, 0);
    if (held + supply.inboundOf(site, line.goodType) < line.amount) return false;
  }
  return true;
}

/** Add to `goods` each good of `site`'s bill not yet on site in full, whatever is inbound: a superset of
 *  {@link neededConstructionGoods} under any tally. */
export function addUndeliveredConstructionGoods(
  world: World,
  ctx: ContentContext,
  site: Entity,
  goods: Set<number>,
): void {
  const stock = world.tryGet(site, Stockpile)?.amounts;
  for (const line of constructionBillOf(world, ctx, site)) {
    if (Math.max(stock?.get(line.goodType) ?? 0, 0) < line.amount) goods.add(line.goodType);
  }
}
