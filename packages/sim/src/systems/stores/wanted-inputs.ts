import {
  type BuildingType,
  type ContentSet,
  type GoodQuantity,
  PRAYER_SITE,
  type Recipe,
  recipesForNation,
  templeOilSlotOf,
} from '@open-northland/data';
import { Building, ownerOf, Settler } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext } from '../context.js';
import { typeAllowed } from '../progression/availability.js';
import { houseNationOf, type StandingHouseFields } from '../readviews/house.js';
import { assignedWorkers } from './assigned-workers.js';

/**
 * Whether a house of `type` and `nation` takes `goodType` in as an input: true unless a recipe of it
 * consumes the good, none turns it out, and every recipe consuming it makes a product `allowed` refuses.
 * The recipes are the nation's (`recipesForNation`), and a good only another nation's own recipe consumes
 * is refused. A building type is shared by every nation, so one nation's recipe may bring in an input no
 * other nation uses. The same holds for the good some nation's temple rites burn, `riteGood` being the
 * house's nation's own.
 */
export function inputWantedBy(
  type: Pick<BuildingType, 'recipes' | 'nationRecipes' | 'produces' | 'stock' | 'prayerSite'>,
  goodType: number,
  allowed: (good: number) => boolean,
  nation: number | undefined,
  riteGood?: number,
): boolean {
  if (isRiteShelf(type, goodType)) return riteGood === goodType;
  if (type.produces.includes(goodType)) return true;
  const recipes = recipesForNation(type, nation);
  const consumes = (recipe: Recipe): boolean => recipe.inputs.some((input) => input.goodType === goodType);
  if (nationInputOf(type, goodType) && !recipes.some(consumes)) return false;
  let consumed = false;
  for (const recipe of recipes) {
    if (recipe.outputs.some((output) => output.goodType === goodType)) return true;
    if (!consumes(recipe)) continue;
    consumed = true;
    if (recipe.outputs.every((output) => allowed(output.goodType))) return true;
  }
  return !consumed;
}

/** Whether a temple's slot of `goodType` holds what rites burn: every input but its oil. */
function isRiteShelf(type: Pick<BuildingType, 'stock' | 'prayerSite'>, goodType: number): boolean {
  return (
    type.prayerSite === PRAYER_SITE.temple &&
    templeOilSlotOf(type)?.goodType !== goodType &&
    type.stock.some((slot) => slot.input && slot.goodType === goodType)
  );
}

/** Whether a nation recipe at `type` and the shared recipe it replaces differ on consuming `goodType`: the
 *  inputs a house's nation decides. A good both consume stays an input of every house. */
function nationInputOf(type: Pick<BuildingType, 'recipes' | 'nationRecipes'>, goodType: number): boolean {
  const entries = type.nationRecipes;
  if (entries === undefined) return false;
  const consumes = (recipe: Recipe): boolean => recipe.inputs.some((input) => input.goodType === goodType);
  for (const { recipe } of entries) {
    const product = recipe.outputs[0]?.goodType;
    const shared = type.recipes.find((candidate) => candidate.outputs[0]?.goodType === product);
    if (consumes(recipe) !== (shared !== undefined && consumes(shared))) return true;
  }
  return false;
}

/**
 * Whether `house` takes `goodType` in ({@link inputWantedBy}) by its nation's recipes, under its owner's
 * permissions ({@link typeAllowed}) for the tribe of any worker bound there, or for the house's nation
 * while nobody is, as production's permission reads a whole workplace.
 */
export function houseWantsInput(
  world: World,
  ctx: ContentContext,
  house: Entity,
  building: StandingHouseFields,
  goodType: number,
): boolean {
  // The closures over the parameters live apart: here they would cost an allocation on every call.
  return (
    scopedInputs(ctx.content).get(building.buildingType)?.has(goodType) !== true ||
    ownerWantsInput(world, ctx, house, building, goodType)
  );
}

/** The inputs of `house`'s recipes it takes in ({@link houseWantsInput}). */
export function wantedInputsOf(world: World, ctx: ContentContext, house: Entity): readonly GoodQuantity[] {
  const building = world.tryGet(house, Building);
  if (building === undefined) return [];
  const inputs = contentIndex(ctx.content).mergedRecipeByBuilding.get(building.buildingType)?.inputs ?? [];
  const wanted = (input: GoodQuantity): boolean =>
    houseWantsInput(world, ctx, house, building, input.goodType);
  return inputs.every(wanted) ? inputs : inputs.filter(wanted);
}

function ownerWantsInput(
  world: World,
  ctx: ContentContext,
  house: Entity,
  building: StandingHouseFields,
  goodType: number,
): boolean {
  const type = contentIndex(ctx.content).buildings.get(building.buildingType);
  if (type === undefined) return true;
  const owner = ownerOf(world, house);
  const nation = houseNationOf(ctx.content, building);
  const riteGood =
    nation === undefined ? undefined : contentIndex(ctx.content).tribes.get(nation)?.templeRites?.goodType;
  const wantedFor = (tribe: number): boolean =>
    inputWantedBy(
      type,
      goodType,
      (good) => typeAllowed(world, ctx, owner, tribe, 'good', good),
      nation,
      riteGood,
    );
  const workers = assignedWorkers(world, house);
  if (workers.length === 0) return nation === undefined || wantedFor(nation);
  return workers.some((worker) => {
    const tribe = world.tryGet(worker, Settler)?.tribe;
    return tribe !== undefined && wantedFor(tribe);
  });
}

/** Content-keyed, per building type: the inputs some nation's own permissions or recipes refuse, whose
 *  house alone asks the owner's ({@link houseWantsInput}). A nation is a tribe with a building set. */
const scopedByContent = new WeakMap<ContentSet, ReadonlyMap<number, ReadonlySet<number>>>();

function scopedInputs(content: ContentSet): ReadonlyMap<number, ReadonlySet<number>> {
  let scoped = scopedByContent.get(content);
  if (scoped === undefined) {
    const nations = content.tribes.filter((tribe) => tribe.buildingSet !== undefined);
    const everyNation = (good: number): boolean =>
      nations.every((tribe) => tribe.permissions?.good.includes(good) ?? true);
    const byType = new Map<number, ReadonlySet<number>>();
    for (const type of content.buildings) {
      const goods = new Set<number>();
      for (const recipe of [...type.recipes, ...(type.nationRecipes ?? []).map((entry) => entry.recipe)])
        for (const input of recipe.inputs)
          if (
            nationInputOf(type, input.goodType) ||
            !inputWantedBy(type, input.goodType, everyNation, undefined)
          )
            goods.add(input.goodType);
      for (const { goodType } of type.stock) if (isRiteShelf(type, goodType)) goods.add(goodType);
      if (goods.size > 0) byType.set(type.typeId, goods);
    }
    scoped = byType;
    scopedByContent.set(content, scoped);
  }
  return scoped;
}
