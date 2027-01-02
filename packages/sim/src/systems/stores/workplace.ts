import {
  BUILDING_KIND,
  type ContentSet,
  type GoodQuantity,
  postingJobOf,
  type Recipe,
  weaponClassOf,
} from '@open-northland/data';
import { Building, UnderConstruction, Upgrading } from '../../components/index.js';
import { isCarrierJobId } from '../../core/content-index/jobs.js';
import { contentIndex, type WorkerPost } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { homeTaxOf, isTempleSupply } from '../readviews/buildings.js';
import { exportedGoodForm, isFoodKeptAtHome } from '../readviews/food.js';
import { type HouseKey, houseLookOf, houseNationOf, type StandingHouseFields } from '../readviews/house.js';
import { livestockTribeOfGood } from '../readviews/tribes/livestock.js';
import { marketRecipeOf } from './market-recipe.js';
import { recipeTablesOf } from './recipe-cost.js';

// What a building type declares: its products, job slots, and stored goods. Which slots run the craft
// and who fills them is ./operators.ts.

/**
 * The union of a building's per-product recipes at the match's production cost ({@link recipesByProductOf}):
 * inputs summed, one output line per product; a market's orders read as one too ({@link marketRecipeOf}). An
 * operator fetches against its own rotation's narrower `operatorRecipes` instead.
 */
export function mergedRecipeOf(world: World, ctx: ContentContext, building: Entity): Recipe | undefined {
  const b = world.tryGet(building, Building);
  if (b === undefined) return undefined;
  const tables = recipeTablesOf(world, ctx.content);
  const byNation = tables.nationMergedRecipeByBuilding.get(b.buildingType);
  const own = byNation === undefined ? undefined : nationEntryOf(ctx.content, b, byNation);
  return own ?? tables.mergedRecipeByBuilding.get(b.buildingType) ?? marketRecipeOf(world, ctx, building);
}

/** {@link mergedRecipeOf} of a building type as `nation` builds it, by the content's own amounts. */
export function nationMergedRecipe(
  content: ContentSet,
  typeId: number,
  nation: number | undefined,
): Recipe | undefined {
  const index = contentIndex(content);
  const own = nation === undefined ? undefined : index.nationMergedRecipeByBuilding.get(typeId)?.get(nation);
  return own ?? index.mergedRecipeByBuilding.get(typeId);
}

/** The entry of `house`'s nation in a per-nation table, or undefined when its nation has none. */
function nationEntryOf<T>(
  content: ContentSet,
  house: HouseKey,
  byNation: ReadonlyMap<number, T>,
): T | undefined {
  const nation = houseNationOf(content, house);
  return nation === undefined ? undefined : byNation.get(nation);
}

/**
 * Whether a fetch may lift `goodType` out of `store`: a workshop's stock of a good its own recipe
 * consumes is the reserve it needs to run, so nobody else may take it, and a house keeps some stock for
 * itself ({@link keepsOwnStock}). Authored rule, keyed on recipe inputs, so a slot no recipe consumes
 * stays strippable.
 */
export function mayFetchGoodFrom(
  world: World,
  ctx: ContentContext,
  store: Entity,
  goodType: number,
): boolean {
  return (
    !recipeConsumes(mergedRecipeOf(world, ctx, store)?.inputs, goodType) &&
    !keepsOwnStock(world, ctx, store, goodType)
  );
}

/** Whether a part-used unit of `goodType` may lie on `store`'s shelf: only where a settler may take it out
 *  again ({@link mayFetchGoodFrom}), never where a recipe, a site or a temple would use it up as a whole one. */
export function shelvesOpened(world: World, ctx: ContentContext, store: Entity, goodType: number): boolean {
  return !world.has(store, UnderConstruction) && mayFetchGoodFrom(world, ctx, store, goodType);
}

/** Whether `house` keeps its stock of `goodType` for itself: a home's food ({@link isFoodKeptAtHome}) and
 *  what a temple holds for its priests ({@link isTempleSupply}). */
export function keepsOwnStock(world: World, ctx: ContentContext, house: Entity, goodType: number): boolean {
  return isFoodKeptAtHome(world, ctx, house, goodType) || isTempleSupply(world, ctx, house, goodType);
}

/** {@link mayFetchGoodFrom}'s test with the recipe already in hand; undefined inputs mean no recipe. */
export function recipeConsumes(inputs: readonly GoodQuantity[] | undefined, goodType: number): boolean {
  if (inputs === undefined) return false;
  for (const input of inputs) {
    if (input.goodType === goodType) return true;
  }
  return false;
}

/**
 * A building's per-product recipe table keyed by product good type, at the match's production cost; a
 * house of a nation with recipes of its own runs those (`recipesForNation`). Iteration follows the type's
 * `recipes` content order, so map order is deterministic.
 */
export function recipesByProductOf(
  world: World,
  ctx: SystemContext,
  building: Entity,
): ReadonlyMap<number, Recipe> | undefined {
  const b = world.tryGet(building, Building);
  if (b === undefined) return undefined;
  const tables = recipeTablesOf(world, ctx.content);
  const byNation = tables.nationRecipeByProductByBuilding.get(b.buildingType);
  const own = byNation === undefined ? undefined : nationEntryOf(ctx.content, b, byNation);
  return own ?? tables.recipeByProductByBuilding.get(b.buildingType);
}

/**
 * The goods a building's type produces (`logicproduction`), empty for a passive store. The asset pipeline
 * synthesizes a recipe for every producing building (`fillBuildingRecipes`), so a field producer must be
 * keyed on the good's `farming` block (`farmWorkGood`), never on recipe absence.
 */
export function buildingProduces(world: World, ctx: ContentContext, building: Entity): readonly number[] {
  const b = world.tryGet(building, Building);
  if (b === undefined) return EMPTY_PRODUCES;
  return contentIndex(ctx.content).buildings.get(b.buildingType)?.produces ?? EMPTY_PRODUCES;
}

const EMPTY_PRODUCES: readonly number[] = [];

/**
 * Whether `building` turns `goodType` out rather than keeping it: a good its type produces
 * (`logicproduction`), makes by a recipe or, a home, pays as its tax. `produces` is wider than the recipes on
 * purpose: the animal farm's wares come off the slaughter clip. A species good is neither: its row counts the
 * animals grazing outside, so nobody may carry one off a shelf.
 */
export function isWorkplaceOutput(
  world: World,
  ctx: SystemContext,
  building: Entity,
  goodType: number,
): boolean {
  if (livestockTribeOfGood(ctx.content, goodType) !== null) return false;
  if (buildingProduces(world, ctx, building).includes(goodType)) return true;
  if (homeTaxGoodOf(world, ctx, building) === goodType) return true;
  return mergedRecipeOf(world, ctx, building)?.outputs.some((o) => o.goodType === goodType) === true;
}

/** The good the families of `building`, a home, pay its owner, which carriers take out like a workshop's wares;
 *  undefined for any other house. */
export function homeTaxGoodOf(world: World, ctx: ContentContext, building: Entity): number | undefined {
  const b = world.tryGet(building, Building);
  return b === undefined ? undefined : homeTaxOf(ctx.content, b)?.goodType;
}

/** Whether a building type is a storehouse or the headquarters, the houses a storage minimum binds. */
export function isStorehouseType(content: ContentSet, buildingType: number): boolean {
  return contentIndex(content).buildings.get(buildingType)?.kind === BUILDING_KIND.storage;
}

/** Whether a building type takes general deliveries into store: it runs no recipe or market and fills no
 *  stock of its own. Homes, farms and towers pass too; {@link isStorehouseType} names the storehouses alone. */
export function isStorageBuildingType(content: ContentSet, buildingType: number): boolean {
  const index = contentIndex(content);
  return (
    !index.mergedRecipeByBuilding.has(buildingType) &&
    index.buildings.get(buildingType)?.refillsOwnStock !== true &&
    index.buildings.get(buildingType)?.market === undefined
  );
}

/** Whether a building type may mark goods as priority: a store that takes general deliveries and posts
 *  porters to fetch them (storehouses, the headquarters, the barracks, towers). */
export function keepsStorePriority(content: ContentSet, buildingType: number): boolean {
  const index = contentIndex(content);
  const row = index.buildings.get(buildingType);
  return row !== undefined && buildingRowKeepsPriority(row, (jobType) => index.jobs.get(jobType));
}

/** {@link keepsStorePriority} on a content row, for a reader holding the rows rather than the set. */
export function buildingRowKeepsPriority(
  row: Pick<ContentSet['buildings'][number], 'recipes' | 'refillsOwnStock' | 'market' | 'workers'>,
  jobOf: (jobType: number) => { readonly id: string } | undefined,
): boolean {
  if (row.recipes.length > 0 || row.refillsOwnStock === true || row.market !== undefined) return false;
  return row.workers.some((slot) => {
    const job = jobOf(slot.jobType);
    return job !== undefined && isCarrierJobId(job.id);
  });
}

/** Whether `building` keeps its own shelf of produced goods full with no worker: the well and the hive. It
 *  carries no recipe, yet its stock is output, not a passive store's reserve. */
export function refillsOwnStock(world: World, ctx: ContentContext, building: Entity): boolean {
  const b = world.tryGet(building, Building);
  return b !== undefined && contentIndex(ctx.content).buildings.get(b.buildingType)?.refillsOwnStock === true;
}

/** The goods a finished self-filling house gives without end ({@link takeOffShelf}): none for any other
 *  building, nor for one still going up or upgrading. */
export function refillingGoodsOf(world: World, ctx: ContentContext, building: Entity): readonly number[] {
  const b = world.tryGet(building, Building);
  if (b === undefined || b.built < ONE || !refillsOwnStock(world, ctx, building)) return EMPTY_PRODUCES;
  if (world.has(building, UnderConstruction) || world.has(building, Upgrading)) return EMPTY_PRODUCES;
  return buildingProduces(world, ctx, building);
}

/** The job types a building type's worker posts take (`logicworker <job> <count>`, a soldier class's as
 *  the soldier's). */
export function buildingWorkerJobs(world: World, ctx: ContentContext, building: Entity): ReadonlySet<number> {
  const typeId = knownBuildingTypeId(world, ctx, building);
  if (typeId === undefined) return EMPTY_JOBS;
  return contentIndex(ctx.content).workerJobsByBuilding.get(typeId) ?? EMPTY_JOBS;
}

/** A house's worker posts ({@link WorkerPost}), in slot order: a nation's look of a type may hold more or
 *  fewer men of a trade than the type states. One shared list per look. */
export function workerPostsOf(content: ContentSet, house: StandingHouseFields): readonly WorkerPost[] {
  return (
    houseLookOf(content, house)?.workers ??
    contentIndex(content).workerPostsByBuilding.get(house.buildingType) ??
    EMPTY_POSTS
  );
}

/** Whether a man of trade `jobType`, played as `armedClass` (undefined for none), takes `post`: a class's
 *  post only a man of that class, whichever good of the class he holds, or of one that shares its posts
 *  ({@link postingJobOf}), and any other post a man of none. */
export function takesPost(
  content: ContentSet,
  post: WorkerPost,
  jobType: number | null,
  armedClass: number | undefined,
): boolean {
  if (post.jobType !== jobType) return false;
  if (post.weaponGood === undefined) return armedClass === undefined;
  return (
    armedClass !== undefined &&
    weaponClassOf(content, post.jobType, post.weaponGood) === postingJobOf(content, armedClass)
  );
}

const EMPTY_POSTS: readonly WorkerPost[] = [];

function knownBuildingTypeId(world: World, ctx: ContentContext, building: Entity): number | undefined {
  const b = world.tryGet(building, Building);
  if (b === undefined) return undefined;
  return contentIndex(ctx.content).buildings.get(b.buildingType)?.typeId;
}

const EMPTY_JOBS: ReadonlySet<number> = new Set<number>();

/** The good types a building type's `stock` slots hold; undefined when it declares none. */
export function workplaceStoredGoods(
  world: World,
  ctx: SystemContext,
  building: Entity,
): ReadonlySet<number> | undefined {
  const b = world.tryGet(building, Building);
  if (b === undefined) return undefined;
  return contentIndex(ctx.content).storedGoodsByBuilding.get(b.buildingType);
}

/**
 * Whether a workplace whose {@link workplaceStoredGoods} are `stored` counts `goodType` as one of its
 * wares, including a dish banked in its edible form. Type-level on purpose: employment does not wait for
 * `built`, so a gatherer posted to a half-raised warehouse answers for the store it will be.
 */
export function workplaceStocksGood(
  ctx: SystemContext,
  stored: ReadonlySet<number>,
  goodType: number,
): boolean {
  return stored.has(goodType) || stored.has(exportedGoodForm(ctx, goodType));
}

/**
 * Whether a job is the transport trade, the original's carrier (`logicworker 24`), which ferries goods but
 * never operates a craft. Approximation: the readable rule files carry no transport flag, so this keys on
 * the content job's stable `'carrier'` id slug.
 */
export function isCarrierJob(ctx: ContentContext, jobType: number): boolean {
  const job = contentIndex(ctx.content).jobs.get(jobType);
  return job !== undefined && isCarrierJobId(job.id);
}
