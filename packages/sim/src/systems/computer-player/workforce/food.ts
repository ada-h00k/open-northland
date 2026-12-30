import type { BuildingType, ContentSet } from '@open-northland/data';
import { Building, Female, JobAssignment, Settler, Stockpile } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeSettlers } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { childFoodCost } from '../../family/children/index.js';
import { isAdultSettler } from '../../family/eligibility.js';
import { isEdibleFoodIn, isFisherJob, isHunterJob, isSoldier } from '../../readviews/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import type { SeatStock } from '../../stores/index.js';
import { homeStockOf } from '../home-stock.js';
import type { SeatSupply } from './supply.js';
import type { StaffingTally } from './tally.js';

/** Owner ruling: a seat short of food before its animal farm and bakery produce sends a second and a
 *  third hunter out. */
export const FOOD_SHORTAGE_HUNTERS = 2;

/** The base hunters a seat putting its hands on food first (`foodHandsFirst`) keeps standing (authored): a
 *  third brought no more meat on magiczny_las, where the game near the base runs out. */
export const FOOD_FIRST_HUNTERS = 2;

/** The farmers of such a seat once its mill stands (authored): the second a minimum post, the third at the
 *  target tier until every seat's are minimum posts (`./staffing-rows.ts`), both only while the grain runs
 *  short. Its mill, animal farm and building sites waited on 2-5 wheat from game minute 20 to 35. */
export const FOOD_FIRST_FARMERS = { min: 2, target: 3 } as const;

/** The seat runs short of food below this many edible units in store per settler, women and children
 *  included, and has enough again from {@link FOOD_COMFORT_UNITS_PER_SETTLER} (authored: one meal and two
 *  meals a mouth, so a hunter hired at the one line keeps his post until the other). */
export const FOOD_SHORT_UNITS_PER_SETTLER = 1;
export const FOOD_COMFORT_UNITS_PER_SETTLER = 2;

/**
 * The food-shortage hunters the seat keeps beside its opening hunter (owner ruling): up to
 * {@link FOOD_SHORTAGE_HUNTERS} while its store runs short of food, none once a workshop making food (the
 * animal farm, a bakery) has a worker, since the farms feed the seat from then on. A seat `fishing`
 * (`fishersWanted`) gets none: its fishers catch more than a hunter. `held` is how many it keeps
 * now, which hold to the comfort line instead of the short one.
 */
export function foodHunters(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  supply: SeatSupply,
  tally: StaffingTally,
  held: number,
  fishing: boolean,
): number {
  if (fishing || foodWorkshopWorks(world, ctx, owned, tally)) return 0;
  const perSettler = held > 0 ? FOOD_COMFORT_UNITS_PER_SETTLER : FOOD_SHORT_UNITS_PER_SETTLER;
  return storedFoodUnits(ctx.content, supply) < homeSettlers(world, ctx, player).length * perSettler
    ? FOOD_SHORTAGE_HUNTERS
    : 0;
}

/** The edible units in `stock`, the summary bar's figure, so food a home already holds does not count. */
export function storedFoodUnits(content: ContentSet, stock: Pick<SeatStock, 'units'>): number {
  let food = 0;
  for (const good of edibleGoods(content)) food += stock.units(good);
  return food;
}

/** The food the next child of each of the seat's women costs. */
export function nextChildrenCost(world: World, ctx: SystemContext, player: number): number {
  let women = 0;
  const settlers = homeSettlers(world, ctx, player);
  for (let i = 0; i < settlers.length; i++) {
    const e = settlers[i] as Entity;
    if (world.has(e, Female) && isAdultSettler(world, e)) women++;
  }
  return women * childFoodCost(world, player);
}

/** The children a woman bears while a further food house rises (authored): one in some five minutes, and the house
 *  with its crew takes about ten. */
const CHILDREN_PER_HOUSE_RISING = 2;

/** Whether the food in the seat's stores and its homes' larders (`owned`) falls under what the women's next
 *  {@link CHILDREN_PER_HOUSE_RISING} children cost ({@link nextChildrenCost}) and a ration for each soldier. */
export function foodRunsShort(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): boolean {
  let food = storedFoodUnits(ctx.content, homeStockOf(world, ctx, player));
  const { buildings } = contentIndex(ctx.content);
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    if (buildings.get(world.get(e, Building).buildingType)?.kind !== 'home') continue;
    for (const good of edibleGoods(ctx.content)) food += world.tryGet(e, Stockpile)?.amounts.get(good) ?? 0;
  }
  let soldiers = 0;
  const settlers = homeSettlers(world, ctx, player);
  for (let i = 0; i < settlers.length; i++) {
    if (isSoldier(world, ctx.content, settlers[i] as Entity)) soldiers++;
  }
  return food < CHILDREN_PER_HOUSE_RISING * nextChildrenCost(world, ctx, player) + soldiers;
}

/** Whether a workplace of `type` makes food: a recipe output, or a produced good such as the meat an
 *  animal farm's breeder butchers (`produces`), not the mill's flour. */
function makesFood(ctx: SystemContext, type: BuildingType): boolean {
  const outputs = contentIndex(ctx.content).mergedRecipeByBuilding.get(type.typeId)?.outputs ?? [];
  return (
    outputs.some((o) => isEdibleFoodIn(ctx.content, o.goodType)) ||
    type.produces.some((good) => isEdibleFoodIn(ctx.content, good))
  );
}

/** Whether a workplace of `type` belongs to the food chain: it makes food ({@link makesFood}), or a good a
 *  food chain workplace's recipe takes, as the mill's flour for the bakery and the farm's grain for the
 *  mill and the animal farm. */
export function inFoodChain(ctx: SystemContext, type: BuildingType): boolean {
  return foodChainTypes(ctx).has(type.typeId);
}

const foodChainByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

/** The food chain's workplace types ({@link inFoodChain}), grown upstream to a fixed point:
 *  content-static, so memoized per content. */
function foodChainTypes(ctx: SystemContext): ReadonlySet<number> {
  let chain = foodChainByContent.get(ctx.content);
  if (chain !== undefined) return chain;
  const index = contentIndex(ctx.content);
  const workplaces = ctx.content.buildings.filter((b) => b.kind === 'workplace');
  const types = new Set(foodMakerTypes(ctx));
  const outputsOf = (b: BuildingType): number[] => [
    ...(index.mergedRecipeByBuilding.get(b.typeId)?.outputs ?? []).map((o) => o.goodType),
    ...b.produces,
  ];
  for (let grown = true; grown; ) {
    grown = false;
    const wanted = new Set<number>();
    for (const typeId of types)
      for (const input of index.mergedRecipeByBuilding.get(typeId)?.inputs ?? []) wanted.add(input.goodType);
    for (const b of workplaces) {
      if (types.has(b.typeId) || !outputsOf(b).some((good) => wanted.has(good))) continue;
      types.add(b.typeId);
      grown = true;
    }
  }
  chain = types;
  foodChainByContent.set(ctx.content, chain);
  return chain;
}

const foodMakersByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

/** The workplace types making food ({@link makesFood}): content-static, so memoized per content. */
function foodMakerTypes(ctx: SystemContext): ReadonlySet<number> {
  let makers = foodMakersByContent.get(ctx.content);
  if (makers === undefined) {
    makers = new Set(
      ctx.content.buildings.filter((b) => b.kind === 'workplace' && makesFood(ctx, b)).map((b) => b.typeId),
    );
    foodMakersByContent.set(ctx.content, makers);
  }
  return makers;
}

/** Whether `e` is a built workplace making food ({@link foodMakerTypes}). */
function isBuiltFoodMaker(world: World, makers: ReadonlySet<number>, e: Entity): boolean {
  return makers.has(world.get(e, Building).buildingType) && isBuilt(world, e);
}

/** Whether any built workplace among `owned` makes food ({@link makesFood}). */
export function foodWorkshopBuilt(world: World, ctx: SystemContext, owned: readonly Entity[]): boolean {
  const makers = foodMakerTypes(ctx);
  return owned.some((e) => isBuiltFoodMaker(world, makers, e));
}

/** The seat's food sources at work: `staples`, its built workplaces making food ({@link makesFood}) that
 *  employ anybody and its fishers, and `hunters`, its hunting men but those of its hunters' houses, which
 *  are staples themselves. */
export interface FoodSources {
  readonly staples: number;
  readonly hunters: number;
}

/** The seat's {@link FoodSources}. */
export function foodSourcesAtWork(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): FoodSources {
  const makers = foodMakerTypes(ctx);
  let staples = 0;
  let hunters = 0;
  for (const e of owned)
    if (isBuiltFoodMaker(world, makers, e) && assignedWorkers(world, e).length > 0) staples++;
  for (const e of homeSettlers(world, ctx, player)) {
    const job = world.get(e, Settler).jobType;
    if (isFisherJob(ctx.content, job)) staples++;
    else if (isHunterJob(ctx.content, job)) {
      const workplace = world.tryGet(e, JobAssignment)?.workplace;
      if (workplace === undefined || !isBuiltFoodMaker(world, makers, workplace)) hunters++;
    }
  }
  return { staples, hunters };
}

/** Whether a built workplace that makes food ({@link makesFood}) employs anybody. */
function foodWorkshopWorks(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  tally: StaffingTally,
): boolean {
  const makers = foodMakerTypes(ctx);
  for (const e of owned) {
    if (!isBuiltFoodMaker(world, makers, e)) continue;
    for (const count of tally.get(e)?.values() ?? []) if (count > 0) return true;
  }
  return false;
}

const edibleGoodsCache = new WeakMap<ContentSet, readonly number[]>();

/** Every good a settler can eat, the dishes before their conversion included. */
function edibleGoods(content: ContentSet): readonly number[] {
  let goods = edibleGoodsCache.get(content);
  if (goods === undefined) {
    goods = content.goods.filter((g) => isEdibleFoodIn(content, g.typeId)).map((g) => g.typeId);
    edibleGoodsCache.set(content, goods);
  }
  return goods;
}
