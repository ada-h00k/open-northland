import {
  type ContentSet,
  type Recipe,
  recipeNationsOf,
  recipesForNation,
  type WorkerSlot,
} from '@open-northland/data';
import { harvestCapableJobs } from './atomics.js';
import { isCarrierJobId } from './jobs.js';

const asAuthored = (recipe: Recipe): Recipe => recipe;

/** The per-building-type `product → recipe` tables, first-wins per typeId and per product; a recipe's
 *  product key is its first output's goodType. Types without recipes are absent. `cost` gives the recipe
 *  a world runs in place of the authored one. */
export function recipeProductTables(
  content: ContentSet,
  cost: (recipe: Recipe) => Recipe = asAuthored,
): ReadonlyMap<number, ReadonlyMap<number, Recipe>> {
  const map = new Map<number, ReadonlyMap<number, Recipe>>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.recipes.length === 0) continue;
    const byProduct = new Map<number, Recipe>();
    for (const recipe of b.recipes) {
      const product = recipe.outputs[0]?.goodType;
      if (product !== undefined && !byProduct.has(product)) byProduct.set(product, cost(recipe));
    }
    if (byProduct.size > 0) map.set(b.typeId, byProduct);
  }
  return map;
}

/** Per building type with nation recipes, per such nation: its `product → recipe` table, the shared table
 *  with that nation's own recipes in place (`recipesForNation`), in the same product order. `cost` as
 *  {@link recipeProductTables} takes it. */
export function nationRecipeProductTables(
  content: ContentSet,
  cost: (recipe: Recipe) => Recipe = asAuthored,
): ReadonlyMap<number, ReadonlyMap<number, ReadonlyMap<number, Recipe>>> {
  const map = new Map<number, ReadonlyMap<number, ReadonlyMap<number, Recipe>>>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.recipes.length === 0 || b.nationRecipes === undefined) continue;
    const byNation = new Map<number, ReadonlyMap<number, Recipe>>();
    for (const nation of recipeNationsOf(b)) {
      const byProduct = new Map<number, Recipe>();
      for (const recipe of recipesForNation(b, nation)) {
        const product = recipe.outputs[0]?.goodType;
        if (product !== undefined && !byProduct.has(product)) byProduct.set(product, cost(recipe));
      }
      byNation.set(nation, byProduct);
    }
    map.set(b.typeId, byNation);
  }
  return map;
}

/** The union view over `recipes`: inputs summed per goodType and outputs merged per goodType, both
 *  ascending; `ticks` is the max (a union never times a cycle, but the field is required). */
export function mergeRecipes(recipes: readonly Recipe[]): Recipe {
  const inputs = new Map<number, number>();
  const outputs = new Map<number, number>();
  let ticks = 1;
  for (const recipe of recipes) {
    for (const io of recipe.inputs) inputs.set(io.goodType, (inputs.get(io.goodType) ?? 0) + io.amount);
    for (const io of recipe.outputs) outputs.set(io.goodType, (outputs.get(io.goodType) ?? 0) + io.amount);
    if (recipe.ticks > ticks) ticks = recipe.ticks;
  }
  const lines = (m: Map<number, number>) =>
    [...m].sort(([a], [c]) => a - c).map(([goodType, amount]) => ({ goodType, amount }));
  return { inputs: lines(inputs), outputs: lines(outputs), ticks };
}

/** The per-building-type union recipes, the single-recipe view the supply AI plans against. First-wins
 *  per typeId; `cost` as {@link recipeProductTables} takes it. */
export function mergedRecipes(
  content: ContentSet,
  cost: (recipe: Recipe) => Recipe = asAuthored,
): ReadonlyMap<number, Recipe> {
  const map = new Map<number, Recipe>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.recipes.length === 0) continue;
    map.set(b.typeId, mergeRecipes(b.recipes.map(cost)));
  }
  return map;
}

/** {@link mergedRecipes} per building type with nation recipes, per such nation. */
export function nationMergedRecipes(
  content: ContentSet,
  cost: (recipe: Recipe) => Recipe = asAuthored,
): ReadonlyMap<number, ReadonlyMap<number, Recipe>> {
  const map = new Map<number, ReadonlyMap<number, Recipe>>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.recipes.length === 0 || b.nationRecipes === undefined) continue;
    const byNation = new Map<number, Recipe>();
    for (const nation of recipeNationsOf(b))
      byNation.set(nation, mergeRecipes(recipesForNation(b, nation).map(cost)));
    map.set(b.typeId, byNation);
  }
  return map;
}

/** Whether a worker slot's trade operates the craft: any trade but a carrier or a gatherer. Approximation:
 *  the readable data does not say which slot operates the craft. */
function operatorSlotRule(content: ContentSet): (jobType: number) => boolean {
  const carrierJobs = new Set(content.jobs.filter((j) => isCarrierJobId(j.id)).map((j) => j.typeId));
  const harvestJobs = harvestCapableJobs(content);
  return (jobType) => !carrierJobs.has(jobType) && !harvestJobs.has(jobType);
}

/** A building's worker post as the sim staffs it: a profession and its head count, a soldier's post with
 *  the weapon good its holder fights with. */
export type WorkerPost = WorkerSlot;

/** The per-building-type {@link WorkerPost}s in slot order - first-wins per typeId unconditionally, so a
 *  first record with zero workers claims the key with an empty list and a later duplicate cannot shadow
 *  it. */
export function workerPostTables(content: ContentSet): ReadonlyMap<number, readonly WorkerPost[]> {
  const map = new Map<number, readonly WorkerPost[]>();
  for (const b of content.buildings) {
    if (map.has(b.typeId)) continue;
    map.set(b.typeId, b.workers);
  }
  return map;
}

/** The per-building-type sets of the trades its {@link WorkerPost}s take. */
export function workerJobSets(
  posts: ReadonlyMap<number, readonly WorkerPost[]>,
): ReadonlyMap<number, ReadonlySet<number>> {
  const map = new Map<number, ReadonlySet<number>>();
  for (const [typeId, slots] of posts) map.set(typeId, new Set(slots.map((w) => w.jobType)));
  return map;
}

/**
 * The per-building-type operator-job sets: the worker slots minus the carrier and gatherer trades, so a
 * gatherer fetching a workshop's raw input never satisfies the production worker-presence gate. A
 * carrier-or-gatherer-only type keeps its whole slot set, since its lone carrier is then its operator.
 * The hunters of a house that draws game dress it there, so they are its operators.
 * Keyed like {@link workerJobSets}; a type with no worker slots maps to the empty set.
 */
export function operatorJobSets(
  workerJobs: ReadonlyMap<number, ReadonlySet<number>>,
  content: ContentSet,
): ReadonlyMap<number, ReadonlySet<number>> {
  const isOperatorSlot = operatorSlotRule(content);
  const carrierJobs = new Set(content.jobs.filter((j) => isCarrierJobId(j.id)).map((j) => j.typeId));
  const gameHouses = new Set(content.buildings.filter((b) => b.game !== undefined).map((b) => b.typeId));
  const map = new Map<number, ReadonlySet<number>>();
  for (const [typeId, jobs] of workerJobs) {
    const dresses = gameHouses.has(typeId);
    const operators = new Set<number>();
    for (const job of jobs) if (isOperatorSlot(job) || (dresses && !carrierJobs.has(job))) operators.add(job);
    map.set(typeId, operators.size > 0 ? operators : jobs);
  }
  return map;
}

/** The per-type stored-good sets; first-wins per typeId, types with no stock slots omitted, where an
 *  employed gatherer stays unrestricted. */
export function storedGoodSets(content: ContentSet): ReadonlyMap<number, ReadonlySet<number>> {
  const map = new Map<number, ReadonlySet<number>>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.stock.length === 0) continue;
    map.set(b.typeId, new Set(b.stock.map((s) => s.goodType)));
  }
  return map;
}

/** The per-type per-good stock-slot capacities - first-wins per typeId and per good within a type;
 *  types with no stock slots omitted. */
export function stockSlotCapacityTables(
  content: ContentSet,
): ReadonlyMap<number, ReadonlyMap<number, number>> {
  const map = new Map<number, ReadonlyMap<number, number>>();
  for (const b of content.buildings) {
    if (map.has(b.typeId) || b.stock.length === 0) continue;
    const slots = new Map<number, number>();
    for (const s of b.stock) {
      if (!slots.has(s.goodType)) slots.set(s.goodType, s.capacity);
    }
    map.set(b.typeId, slots);
  }
  return map;
}

/** The goods of the houses that fill their own shelf: a well's water, a hive's honey. */
export function selfFilledGoods(content: ContentSet): ReadonlySet<number> {
  return new Set(content.buildings.filter((b) => b.refillsOwnStock).flatMap((b) => b.produces));
}
