import { recipesForNation } from '@open-northland/data';
import { goodName } from '@open-northland/i18n';
import {
  entityById,
  nodeOfPosition,
  ONE,
  positionedWithin,
  positionOfNode,
  type TileBox,
  type WorldSnapshot,
} from '@open-northland/sim';
import { entitiesUnder, idsGroupedBy } from '@open-northland/world/game/snapshot/id-index';
import {
  customRulesIn,
  liveAmounts,
  num,
  ownerPlayerOf,
  placedPositionOf,
  type SnapshotEntity,
  settlerTribeOf,
  staffOf,
  workAreaOf,
  workedTicks,
} from '@open-northland/world/game/snapshot/index';
import { houseBonusText } from '../../house-bonus-words.js';
import { shareToPct } from './bars.js';
import {
  type BuildingDef,
  type GoodDef,
  goodDef,
  goodLabel,
  houseNationOf,
  recipeOutputs,
  type UnitPanelModelContext,
} from './context.js';
import { goodEffectText, weaponEffectText } from './good-effect.js';

/** One product row of a workshop's Production section. */
export interface ProductionRow {
  readonly goodType: number;
  /** The product's string id - the row's icon key. */
  readonly goodId?: string;
  readonly label: string;
  /** What the product does when carried, for a draught or an amulet; otherwise empty. */
  readonly effect: string;
  /** The highest progress among the in-flight `Production.cycles` crafting this product; 0 when none
   *  runs, since a finished batch deposits and leaves the list. */
  readonly pct: number;
  /** A batch of this product is in flight, however far along. */
  readonly running: boolean;
  /** What one cycle takes against what the house holds; empty for a craft that takes nothing. */
  readonly inputs: readonly RecipeInputModel[];
}

/** One ingredient of a product's recipe: the units one cycle takes and the whole units on the shelf. */
export interface RecipeInputModel {
  readonly goodType: number;
  readonly goodId?: string;
  readonly label: string;
  readonly have: number;
  readonly need: number;
}

/**
 * The Production section's content: `recipe` for a workshop's per-product rows, `fields` for a workplace
 * producing a field-farmed good (`farming` on the good, no recipe), whose production is the fields its
 * farmers work around the building rather than a recipe.
 */
export type ProductionModel =
  | {
      readonly kind: 'recipe';
      /** One row per producible good, in recipe order; never empty. */
      readonly rows: readonly ProductionRow[];
      /** A farm of several species: the animals it holds over all of them against the room they share. */
      readonly herd?: { readonly held: number; readonly limit: number };
      /** What the house's own bonus adds to each cycle, in words; absent for a house with none. */
      readonly bonus?: string;
    }
  | {
      readonly kind: 'fields';
      /** The farmed good's string id - the icon key. */
      readonly goodId?: string;
      /** The farmed good's display name. */
      readonly label: string;
      /** All standing fields of this farm (growing + ripe). */
      readonly sown: number;
      /** Fields still growing (below their top stage). */
      readonly growing: number;
      /** Ripe fields awaiting the scythe. */
      readonly ripe: number;
    };

interface CropSnapshot {
  readonly farm?: unknown;
  readonly goodType?: unknown;
  readonly stage?: unknown;
  readonly stages?: unknown;
}

function cropOf(e: SnapshotEntity): CropSnapshot | undefined {
  return e.components.Crop as CropSnapshot | undefined;
}

/** A field past its top stage awaits the scythe; one without a stage count never ripens. */
function isRipe(crop: CropSnapshot): boolean {
  return (num(crop.stage) ?? 0) >= (num(crop.stages) ?? Number.POSITIVE_INFINITY);
}

const CROPS_BY_FARM = idsGroupedBy(
  (e) => {
    const crop = cropOf(e);
    return crop === undefined ? undefined : num(crop.farm);
  },
  'crops by farm',
  { values: ['Crop'] },
);

/** Tiles a position reaches past its half-cell node's lattice point: the node spans half a tile, and the
 *  row stagger shifts it by up to half a tile more. */
const NODE_REACH_TILES = 1;

type Position = NonNullable<ReturnType<typeof placedPositionOf>>;

/** Where a farm's plots lie: the farm itself, and the flag of each of its workers who holds one. */
function workCentresOf(snapshot: WorldSnapshot, farm: SnapshotEntity): Position[] {
  const centres: Position[] = [];
  const own = placedPositionOf(farm);
  if (own !== undefined) centres.push(own);
  for (const worker of staffOf(snapshot, farm.id)) {
    const area = workAreaOf(worker);
    const flag = area === undefined ? undefined : entityById(snapshot, area.flag);
    const at = flag === undefined ? undefined : placedPositionOf(flag);
    if (at !== undefined) centres.push(at);
  }
  return centres;
}

/** The fields of `good` with no farm of their own that lie within its radius of one of `farm`'s work
 *  centres: the farm, or a sower's flag. */
function wildCropsNear(snapshot: WorldSnapshot, farm: SnapshotEntity, good: GoodDef): CropSnapshot[] {
  const radius = good.farming?.fieldRadius;
  if (radius === undefined) return [];
  const near = new Map<number, CropSnapshot>();
  for (const centre of workCentresOf(snapshot, farm)) {
    const anchor = nodeOfPosition(centre.x, centre.y);
    // Every position whose node lies within the radius on either axis; the exact test follows.
    const low = positionOfNode(anchor.hx - radius, anchor.hy - radius);
    const high = positionOfNode(anchor.hx + radius, anchor.hy + radius);
    const box: TileBox = {
      minX: low.x / ONE - NODE_REACH_TILES,
      minY: low.y / ONE - NODE_REACH_TILES,
      maxX: high.x / ONE + NODE_REACH_TILES,
      maxY: high.y / ONE + NODE_REACH_TILES,
    };
    for (const field of positionedWithin(snapshot, box, [])) {
      const crop = cropOf(field);
      const at = placedPositionOf(field);
      if (crop?.farm !== null || at === undefined || num(crop.goodType) !== good.typeId) continue;
      const node = nodeOfPosition(at.x, at.y);
      if (Math.abs(node.hx - anchor.hx) + Math.abs(node.hy - anchor.hy) <= radius) near.set(field.id, crop);
    }
  }
  return [...near.values()];
}

/** The Production section of a farm growing `good`: its own fields and the wild ones its sowers tend. */
function fieldsModel(snapshot: WorldSnapshot, farm: SnapshotEntity, good: GoodDef): ProductionModel {
  const own = entitiesUnder(snapshot, CROPS_BY_FARM, farm.id).flatMap((field) => cropOf(field) ?? []);
  const crops = [...own, ...wildCropsNear(snapshot, farm, good)];
  const ripe = crops.filter(isRipe).length;
  return {
    kind: 'fields',
    label: goodName(good),
    sown: crops.length,
    growing: crops.length - ripe,
    ripe,
    goodId: good.id,
  };
}

export function productionModel(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  def: BuildingDef | undefined,
  ent: SnapshotEntity,
): ProductionModel | null {
  // A field-farmed good is checked before the recipes, as the sim does: extracted content synthesizes an
  // abstract recipe for every producer, so a farm would otherwise draw a dead recipe bar.
  const fieldGood = (def?.produces ?? []).map((g) => goodDef(ctx, g)).find((g) => g?.farming !== undefined);
  if (fieldGood !== undefined) return fieldsModel(snapshot, ent, fieldGood);
  const bestPct = cycleFrontRunners(ent, snapshot.tick);
  const herdRows = livestockHerdRows(ctx, def, ent, bestPct, customRulesIn(snapshot).productionCostFactor);
  if (herdRows.length > 1) {
    return { kind: 'recipe', rows: herdRows, herd: sharedHerd(ctx, snapshot, def, ent, herdRows) };
  }
  if (herdRows.length > 0) return { kind: 'recipe', rows: herdRows };
  // A self-filling house (the well, the hive) runs no craft cycle, so a production bar would never move.
  if (def?.refillsOwnStock === true) return null;
  // A vehicle good is built on a hidden yard beside the workshop, never as a cycle, so its bar would
  // never move; the worker picks it in the settler window's craft choices instead.
  // A good the house's nation may not make is no row: one house record serves every nation.
  const nation = houseNationOf(ctx, ent);
  const owner = ownerPlayerOf(ent);
  const outputs = recipeOutputs(ctx, def).filter(
    (o) =>
      goodDef(ctx, o.goodType)?.vehicleHouse === undefined &&
      (nation === undefined || (ctx.goodAllowed?.(o.goodType, nation, owner) ?? true)),
  );
  if (outputs.length === 0) return null; // not a producer - no Production window
  const held = liveAmounts(ent.components.Stockpile);
  const costFactor = customRulesIn(snapshot).productionCostFactor;
  const inputsByProduct = new Map<number, RecipeInputModel[]>();
  for (const recipe of def === undefined ? [] : recipesForNation(def, nation)) {
    const product = recipe.outputs[0]?.goodType;
    if (product === undefined || inputsByProduct.has(product)) continue;
    inputsByProduct.set(product, recipeInputs(ctx, recipe.inputs, held, costFactor));
  }
  // A batch is named after its recipe's first output, and its other goods come with it.
  const batchGood = (goodType: number): number =>
    inputsByProduct.has(goodType)
      ? goodType
      : (def?.recipes.find((r) => r.outputs.some((o) => o.goodType === goodType))?.outputs[0]?.goodType ??
        goodType);
  const rows = outputs.map((o) => {
    const good = goodDef(ctx, o.goodType);
    const goodId = good?.id;
    const batch = batchGood(o.goodType);
    return {
      goodType: o.goodType,
      label: o.amount > 1 ? `${goodLabel(ctx, o.goodType)} ×${o.amount}` : goodLabel(ctx, o.goodType),
      effect: goodEffectText(good?.equip) || weaponEffectText(ctx.weapons, o.goodType),
      pct: bestPct.get(batch) ?? 0,
      running: bestPct.has(batch),
      inputs: inputsByProduct.get(o.goodType) ?? [],
      ...(goodId !== undefined ? { goodId } : {}),
    };
  });
  const bonus = houseBonusText(def, (good) => goodLabel(ctx, good));
  return bonus === '' ? { kind: 'recipe', rows } : { kind: 'recipe', rows, bonus };
}

/** The share of a production batch done at `tick`, over every play the work slowdown gives it; undefined
 *  without a length. */
export function batchShare(batch: unknown, tick: number): number | undefined {
  const cycle = batch as { duration?: unknown; plays?: unknown; played?: unknown } | null;
  const duration = num(cycle?.duration);
  if (duration === undefined || duration <= 0) return undefined;
  const plays = num(cycle?.plays) ?? 1;
  const worked = (num(cycle?.played) ?? 0) * duration + (workedTicks(cycle, tick) ?? 0);
  return worked / (plays * duration);
}

function cycleFrontRunners(ent: SnapshotEntity, tick: number): Map<number, number> {
  const production = ent.components.Production as { cycles?: unknown } | undefined;
  const bestPct = new Map<number, number>();
  for (const c of Array.isArray(production?.cycles) ? production.cycles : []) {
    const cycle = c as { goodType?: unknown } | null;
    const good = num(cycle?.goodType);
    if (good === undefined) continue;
    const pct = shareToPct(batchShare(cycle, tick));
    if (pct > (bestPct.get(good) ?? -1)) bestPct.set(good, pct);
  }
  return bestPct;
}

/**
 * A livestock workplace's Production: one row per species it breeds, named after the species and carrying
 * the herd its farm holds against the row's cap, barred by the breeding cycle in flight. A species the
 * house's nation does not keep shows only while the farm holds some. Empty at any other workplace, which
 * falls through to the per-good rows.
 */
function livestockHerdRows(
  ctx: UnitPanelModelContext,
  def: BuildingDef | undefined,
  ent: SnapshotEntity,
  bestPct: ReadonlyMap<number, number>,
  costFactor: number,
): ProductionRow[] {
  if (def === undefined || ctx.isLivestockWorkplace?.(def.typeId) !== true) return [];
  const held = liveAmounts(ent.components.Stockpile);
  const nation = houseNationOf(ctx, ent);
  const owner = ownerPlayerOf(ent);
  const rows: ProductionRow[] = [];
  for (const recipe of def.recipes) {
    const species = recipe.outputs[0]?.goodType;
    if (species === undefined || ctx.livestockTribeOfGood?.(species) == null) continue;
    const herd = held.get(species) ?? 0;
    const kept = nation === undefined || (ctx.goodAllowed?.(species, nation, owner) ?? true);
    if (!kept && herd === 0) continue;
    const cap = def.stock.find((slot) => slot.goodType === species)?.capacity;
    const goodId = goodDef(ctx, species)?.id;
    rows.push({
      goodType: species,
      label: `${goodLabel(ctx, species)} ${herd}${cap === undefined ? '' : `/${cap}`}`,
      effect: '',
      pct: bestPct.get(species) ?? 0,
      running: bestPct.has(species),
      // What one breeding costs.
      inputs: recipeInputs(ctx, recipe.inputs, held, costFactor),
      ...(goodId !== undefined ? { goodId } : {}),
    });
  }
  return rows;
}

/** The herd the species of `rows` share: a mixed herd's limit where a worker's nation keeps one, else the
 *  widest species row, as the sim's `herdRoom` counts it. */
function sharedHerd(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  def: BuildingDef | undefined,
  farm: SnapshotEntity,
  rows: readonly ProductionRow[],
): { held: number; limit: number } {
  const amounts = liveAmounts(farm.components.Stockpile);
  const species = new Set(rows.map((row) => row.goodType));
  const caps = (def?.stock ?? []).filter((slot) => species.has(slot.goodType)).map((slot) => slot.capacity);
  const mixed = staffOf(snapshot, farm.id).flatMap((worker) => {
    const tribe = settlerTribeOf(worker);
    return ctx.tribes.find((row) => row.typeId === tribe)?.mixedHerd?.limit ?? [];
  });
  return {
    held: [...species].reduce((sum, good) => sum + (amounts.get(good) ?? 0), 0),
    limit: mixed[0] ?? Math.max(0, ...caps),
  };
}

/** A batch's inputs against the shelf, each amount times the match's production cost `costFactor`, as
 *  the sim runs every recipe but a yard-built vehicle's, which has no row here. */
function recipeInputs(
  ctx: UnitPanelModelContext,
  inputs: readonly { goodType: number; amount: number }[],
  held: ReadonlyMap<number, number>,
  costFactor: number,
): RecipeInputModel[] {
  return inputs.map((input) => {
    const goodId = goodDef(ctx, input.goodType)?.id;
    return {
      goodType: input.goodType,
      label: goodLabel(ctx, input.goodType),
      have: held.get(input.goodType) ?? 0,
      need: input.amount * costFactor,
      ...(goodId !== undefined ? { goodId } : {}),
    };
  });
}
