import type { ContentSet } from '@open-northland/data';
import { Building, Stockpile } from '../../../components/index.js';
import type { BillsByType } from '../../../core/content-index/construction.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { ownedRoadSites } from '../../roads/site-index.js';
import { roadConstructionBill } from '../../roads/sites.js';
import { openedUnitsHeld, type SeatStock, wantedInputsOf } from '../../stores/index.js';
import {
  BUILD_ORDER_LOOKAHEAD_ENTRIES,
  type BuildOrder,
  MAX_ACTIVE_CONSTRUCTION_SITES,
  orderSteps,
} from '../build-order/index.js';
import { homeTiersOf } from '../build-order/steps/housing.js';
import { sitesShortfalls } from '../build-order/supply/upgrade-supply.js';
import { FOOD_GROWS_FROM_TICKS, type GamePhase, gamePhase, HOARD_UNITS_BY_PHASE } from '../game-phase.js';
import { homeStockOf } from '../home-stock.js';
import { seatBillsOf } from '../seat-bills.js';
import { COLLECTED_GOOD_IDS } from './collectors/index.js';
import { plannedOperators } from './staffing-rows.js';

/** A managed good's stock lines, in units of the seat's stock beyond what its sites still lack. */
export interface SupplyLines {
  /** What one site takes of the good: its largest bill line in the build order, else its widest
   *  consuming shelf, else one. */
  readonly unit: number;
  readonly short: number;
  readonly comfort: number;
  readonly glut: number;
}

/** One of a good's {@link SupplyLines}, ascending. */
export type SupplyLine = 'short' | 'comfort' | 'glut';

/**
 * The goods the seat's own workshops pass between themselves whose makers' crews and seats the supply lines
 * size, by stable content ids (authored): the farm's grain, the mill's flour and the herb hut's herbs, which
 * the breweries and the druids brew with. The list is authored rather than every intermediate good, because a
 * managed good's lines hire and release its makers; that suits a chain whose consumers' shelves measure its
 * use, not goods such as mead or shoes that settlers draw at their own pace, nor the crockery, which the top
 * pottery's first potter makes without a cap (`craft-plans.ts`). A stocked product's consumers, not the
 * sites, size it, so it hoards no more with the game phase, and the short line is every such shelf the seat has
 * ({@link byConsumers}).
 */
const STOCKED_PRODUCT_GOOD_IDS: readonly string[] = ['wheat', 'flour', 'herb'];

/** The unit of a good no bill takes and no workshop shelves. */
const FALLBACK_SUPPLY_UNIT = 1;

/** Per nation's bills, per build order, per game phase: the lines of every managed good, by good type. */
const linesCache = new WeakMap<
  BillsByType,
  WeakMap<BuildOrder, Map<GamePhase, ReadonlyMap<number, SupplyLines>>>
>();

/**
 * The supply lines in `phase` of every good the build order's bills take, the collected goods, its
 * collector goods and the {@link STOCKED_PRODUCT_GOOD_IDS} (authored approximation). A unit is the good's
 * largest bill line, or for a stocked product the larger of that and its widest consuming shelf. Short
 * covers {@link MAX_ACTIVE_CONSTRUCTION_SITES} sites of the unit, comfort adds the larger of the unit and a
 * consuming workshop's input shelf, and glut adds {@link HOARD_UNITS_BY_PHASE} units per
 * {@link BUILD_ORDER_LOOKAHEAD_ENTRIES} entry on top, a stocked product the opening's in every phase.
 * `bills` are the ones the match charges the seat's nation, by default what every nation's looks share.
 */
export function supplyLines(
  content: ContentSet,
  order: BuildOrder,
  phase: GamePhase,
  bills: BillsByType = contentIndex(content).sharedBills,
): ReadonlyMap<number, SupplyLines> {
  let byOrder = linesCache.get(bills);
  if (byOrder === undefined) {
    byOrder = new WeakMap();
    linesCache.set(bills, byOrder);
  }
  let byPhase = byOrder.get(order);
  if (byPhase === undefined) {
    byPhase = new Map();
    byOrder.set(order, byPhase);
  }
  let lines = byPhase.get(phase);
  if (lines === undefined) {
    lines = deriveLines(content, bills, order, phase);
    byPhase.set(phase, lines);
  }
  return lines;
}

function deriveLines(
  content: ContentSet,
  bills: BillsByType,
  order: BuildOrder,
  phase: GamePhase,
): ReadonlyMap<number, SupplyLines> {
  const index = contentIndex(content);
  const managed = new Set<number>();
  for (const id of [...COLLECTED_GOOD_IDS, ...STOCKED_PRODUCT_GOOD_IDS])
    addKnown(managed, index.goodTypeBySlug.get(id));
  const named = new Set<number>();
  for (const entry of orderSteps(order)) {
    if (entry.kind === 'place' && entry.oneOff === true) continue;
    if (entry.kind === 'collector') addKnown(managed, index.goodTypeBySlug.get(entry.good));
    else if (entry.kind === 'housing') for (const tier of homeTiersOf(content, entry)) named.add(tier);
    else addKnown(named, index.buildingTypeBySlug.get(entry.building));
  }
  // A placement charges the merged bill of the whole tier chain, so that is the bill a unit measures.
  const billUnit = new Map<number, number>();
  const shelf = new Map<number, number>();
  for (const typeId of named) {
    for (const line of bills.get(typeId) ?? []) {
      raiseTo(billUnit, line.goodType, line.amount);
      managed.add(line.goodType);
    }
    const capacities = index.stockSlotCapacityByBuilding.get(typeId);
    for (const input of index.mergedRecipeByBuilding.get(typeId)?.inputs ?? []) {
      raiseTo(shelf, input.goodType, capacities?.get(input.goodType) ?? 0);
    }
  }
  const stocked = new Set<number>();
  for (const id of STOCKED_PRODUCT_GOOD_IDS) addKnown(stocked, index.goodTypeBySlug.get(id));
  const lines = new Map<number, SupplyLines>();
  for (const good of managed) {
    const shelved = shelf.get(good) ?? 0;
    // A stocked product is measured by the shelf its consumers draw it from, whatever small bill lines
    // also take it: a crew sized by a two-grain bill would rest before the mill's shelf was full.
    const unit = stocked.has(good)
      ? Math.max(billUnit.get(good) ?? 0, shelved, FALLBACK_SUPPLY_UNIT)
      : (billUnit.get(good) ?? Math.max(shelved, FALLBACK_SUPPLY_UNIT));
    const short = MAX_ACTIVE_CONSTRUCTION_SITES * unit;
    const comfort = short + Math.max(unit, shelved);
    const hoard = HOARD_UNITS_BY_PHASE[stocked.has(good) ? 'opening' : phase];
    lines.set(good, { unit, short, comfort, glut: comfort + BUILD_ORDER_LOOKAHEAD_ENTRIES * unit * hoard });
  }
  return lines;
}

/** `lines` with those of each {@link STOCKED_PRODUCT_GOOD_IDS} good lifted until short covers a full shelf of it at
 *  every standing house of `owned` that takes it: at the content's lines one miller's flour, 20 units, was seen to
 *  count as enough for four bakeries whose bakers waited for it half their time. */
function byConsumers(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  lines: ReadonlyMap<number, SupplyLines>,
): ReadonlyMap<number, SupplyLines> {
  if (ctx.tick < FOOD_GROWS_FROM_TICKS) return lines;
  const lifted = new Map(lines);
  for (const id of STOCKED_PRODUCT_GOOD_IDS) {
    const good = contentIndex(ctx.content).goodTypeBySlug.get(id);
    const line = good === undefined ? undefined : lines.get(good);
    if (good === undefined || line === undefined) continue;
    const lift = shelvesTaking(world, ctx, owned, good) - line.short;
    if (lift <= 0) continue;
    lifted.set(good, {
      unit: line.unit,
      short: line.short + lift,
      comfort: line.comfort + lift,
      glut: line.glut + lift,
    });
  }
  return lifted;
}

/** The units of `good` the shelves of the standing houses of `owned` that work it up hold. */
export function shelvesTaking(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  good: number,
): number {
  const { stockSlotCapacityByBuilding } = contentIndex(ctx.content);
  let units = 0;
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    if (!isBuilt(world, e)) continue;
    if (!wantedInputsOf(world, ctx, e).some((input) => input.goodType === good)) continue;
    units += stockSlotCapacityByBuilding.get(world.get(e, Building).buildingType)?.get(good) ?? 0;
  }
  return units;
}

function addKnown(set: Set<number>, typeId: number | undefined): void {
  if (typeId !== undefined) set.add(typeId);
}

function raiseTo(map: Map<number, number>, key: number, value: number): void {
  map.set(key, Math.max(map.get(key) ?? 0, value));
}

/**
 * Add what the seat's road sites still lack to `owed`: each unstocked one's whole bill. A finished site
 * also paves its unclaimed neighbours, so this is an upper bound (authored): the gatherers it hires dig
 * the stone the road run will draw next.
 */
function addRoadSiteShortfall(
  world: World,
  ctx: SystemContext,
  player: number,
  owed: Map<number, number>,
): void {
  if (ctx.terrain === undefined) return;
  let unstocked = 0;
  for (const site of ownedRoadSites(world, ctx.terrain, player).values()) if (!site.stocked) unstocked++;
  if (unstocked === 0) return;
  for (const line of roadConstructionBill(world, ctx.content)) {
    owed.set(line.goodType, (owed.get(line.goodType) ?? 0) + unstocked * line.amount);
  }
}

/** What the seat's built workshops take and hold, by good: the planned operators who consume it, and the units on
 *  their input shelves. */
interface WorkshopTotals {
  readonly consumers: ReadonlyMap<number, number>;
  readonly shelved: ReadonlyMap<number, number>;
}

/**
 * One seat's supply this decision: each managed good's surplus (its {@link SeatStock} units minus what
 * the building and road sites still lack) against its {@link SupplyLines} in the decision's game phase.
 * The stock is the summary bar's figure, so the bot and the player read the same number. An unmanaged
 * good is never short.
 */
export class SeatSupply {
  private workshops: WorkshopTotals | undefined;
  private opened: ReadonlyMap<number, number> | undefined;

  private constructor(
    private readonly world: World,
    private readonly ctx: SystemContext,
    private readonly player: number,
    private readonly owned: readonly Entity[],
    private readonly stock: SeatStock,
    private readonly linesByGood: ReadonlyMap<number, SupplyLines>,
    private readonly surplusByGood: ReadonlyMap<number, number>,
  ) {}

  static of(
    world: World,
    ctx: SystemContext,
    player: number,
    owned: readonly Entity[],
    order: BuildOrder,
  ): SeatSupply {
    const lines = byConsumers(
      world,
      ctx,
      owned,
      supplyLines(ctx.content, order, gamePhase(ctx.tick), seatBillsOf(world, ctx, player)),
    );
    const owed = sitesShortfalls(world, ctx, owned);
    addRoadSiteShortfall(world, ctx, player, owed);
    const stock = homeStockOf(world, ctx, player);
    const surplus = new Map<number, number>();
    for (const good of lines.keys()) surplus.set(good, stock.units(good) - (owed.get(good) ?? 0));
    return new SeatSupply(world, ctx, player, owned, stock, lines, surplus);
  }

  /** The seat's units of any good, managed or not, the sites' needs not deducted. */
  units(good: number): number {
    return this.stock.units(good);
  }

  /** The {@link units} a recipe or a yard may use up: the part-used ones left out, those of a colony too
   *  (approximation). */
  wholeUnits(good: number): number {
    this.opened ??= openedUnitsHeld(this.world, this.player);
    return this.units(good) - (this.opened.get(good) ?? 0);
  }

  /** Whether the seat holds more than `units` of the good. */
  exceeds(good: number, units: number): boolean {
    return this.stock.exceeds(good, units);
  }

  lines(good: number): SupplyLines | undefined {
    return this.linesByGood.get(good);
  }

  surplus(good: number): number | undefined {
    return this.surplusByGood.get(good);
  }

  /** Whether the good's surplus lies under `line`; false for an unmanaged good. */
  isUnder(good: number, line: SupplyLine): boolean {
    const lines = this.linesByGood.get(good);
    const surplus = this.surplusByGood.get(good);
    return lines !== undefined && surplus !== undefined && surplus < lines[line];
  }

  /** Whether the good is under the line its lever reads: comfort while `engaged`, so a lever that pulled
   *  at the short line holds until comfort, and short otherwise. */
  isShort(good: number, engaged: boolean): boolean {
    return this.isUnder(good, engaged ? 'comfort' : 'short');
  }

  /** The units the good lacks to its comfort line, 0 at or above it; 0 for an unmanaged good. */
  lackToComfort(good: number): number {
    const lines = this.linesByGood.get(good);
    const surplus = this.surplusByGood.get(good);
    return lines === undefined || surplus === undefined ? 0 : Math.max(0, lines.comfort - surplus);
  }

  atGlut(good: number): boolean {
    return this.lines(good) !== undefined && !this.isUnder(good, 'glut');
  }

  /** The planned operators of the seat's built workshops whose recipes consume the good. */
  plannedConsumers(good: number): number {
    this.workshops ??= this.countWorkshops();
    return this.workshops.consumers.get(good) ?? 0;
  }

  /** The seat's units of the good but those on the input shelves of its built workshops, which nobody takes
   *  back off them. */
  freeUnits(good: number): number {
    this.workshops ??= this.countWorkshops();
    return this.units(good) - (this.workshops.shelved.get(good) ?? 0);
  }

  private countWorkshops(): WorkshopTotals {
    const index = contentIndex(this.ctx.content);
    const consumers = new Map<number, number>();
    const shelved = new Map<number, number>();
    for (let i = 0; i < this.owned.length; i++) {
      const e = this.owned[i] as Entity;
      if (!isBuilt(this.world, e)) continue;
      const inputs = wantedInputsOf(this.world, this.ctx, e);
      const type = index.buildings.get(this.world.get(e, Building).buildingType);
      if (inputs.length === 0 || type === undefined) continue;
      const operators = plannedOperators(this.ctx, type);
      const stock = this.world.tryGet(e, Stockpile)?.amounts;
      for (let j = 0; j < inputs.length; j++) {
        const input = inputs[j];
        if (input === undefined) continue;
        consumers.set(input.goodType, (consumers.get(input.goodType) ?? 0) + operators);
        shelved.set(input.goodType, (shelved.get(input.goodType) ?? 0) + (stock?.get(input.goodType) ?? 0));
      }
    }
    return { consumers, shelved };
  }
}
