import type { BuildingType, ContentSet } from '@open-northland/data';
import { ownerOf, Settler } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext } from '../context.js';
import { typeAllowed } from '../progression/availability.js';
import { houseNationOf, type StandingHouseFields } from '../readviews/house.js';
import { assignedWorkers } from './assigned-workers.js';

/**
 * Whether a house of `type` takes `goodType` in as an input: true unless a recipe of it consumes the good,
 * none turns it out, and every recipe consuming it makes a product `allowed` refuses. A building type is
 * shared by every nation, so one nation's recipe may bring in an input no other nation uses.
 */
export function inputWantedBy(
  type: Pick<BuildingType, 'recipes' | 'produces'>,
  goodType: number,
  allowed: (good: number) => boolean,
): boolean {
  if (type.produces.includes(goodType)) return true;
  let consumed = false;
  for (const recipe of type.recipes) {
    if (recipe.outputs.some((output) => output.goodType === goodType)) return true;
    if (!recipe.inputs.some((input) => input.goodType === goodType)) continue;
    consumed = true;
    if (recipe.outputs.every((output) => allowed(output.goodType))) return true;
  }
  return !consumed;
}

/**
 * Whether `house` takes `goodType` in ({@link inputWantedBy}) under its owner's permissions
 * ({@link typeAllowed}) for the tribe of any worker bound there, or for the house's nation while nobody
 * is, as production's permission reads a whole workplace.
 */
export function houseWantsInput(
  world: World,
  ctx: ContentContext,
  house: Entity,
  building: StandingHouseFields,
  goodType: number,
): boolean {
  if (scopedInputs(ctx.content).get(building.buildingType)?.has(goodType) !== true) return true;
  const type = contentIndex(ctx.content).buildings.get(building.buildingType);
  if (type === undefined) return true;
  const owner = ownerOf(world, house);
  const wantedFor = (tribe: number): boolean =>
    inputWantedBy(type, goodType, (good) => typeAllowed(world, ctx, owner, tribe, 'good', good));
  const workers = assignedWorkers(world, house);
  if (workers.length === 0) {
    const nation = houseNationOf(ctx.content, building);
    return nation === undefined || wantedFor(nation);
  }
  return workers.some((worker) => {
    const tribe = world.tryGet(worker, Settler)?.tribe;
    return tribe !== undefined && wantedFor(tribe);
  });
}

/** Content-keyed, per building type: the inputs some nation's own permissions refuse, whose house alone
 *  asks the owner's ({@link houseWantsInput}). A nation is a tribe with a building set. */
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
      for (const recipe of type.recipes)
        for (const input of recipe.inputs)
          if (!inputWantedBy(type, input.goodType, everyNation)) goods.add(input.goodType);
      if (goods.size > 0) byType.set(type.typeId, goods);
    }
    scoped = byType;
    scopedByContent.set(content, scoped);
  }
  return scoped;
}
