import type { ContentSet } from '@open-northland/data';
import { Equipment, type EquipmentSlot, writeEquipSlot } from '../../components/index.js';
import { ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';

// Carried goods that form another (`EquipClass.formedFrom`): a soldier's plain food and unopened mead
// become one unit of provisions. Run wherever a misc place is filled; only a soldier holds the food.

/** One formed good and the two goods it is made of, as good types. */
interface CarriedRecipe {
  readonly into: number;
  readonly parts: readonly [number, number];
  readonly soldierOnly: boolean;
}

const recipesMemo = new WeakMap<ContentSet, readonly CarriedRecipe[]>();

/** The content's formed goods in `goods` order; one naming a good the content lacks is left out. */
function recipesOf(content: ContentSet): readonly CarriedRecipe[] {
  let recipes = recipesMemo.get(content);
  if (recipes === undefined) {
    const typeById = new Map(content.goods.map((good) => [good.id, good.typeId]));
    const built: CarriedRecipe[] = [];
    for (const good of content.goods) {
      const from = good.equip?.formedFrom;
      if (from === undefined) continue;
      const first = typeById.get(from[0]);
      const second = typeById.get(from[1]);
      if (first === undefined || second === undefined) continue;
      built.push({
        into: good.typeId,
        parts: [first, second],
        soldierOnly: good.equip?.soldierOnly === true,
      });
    }
    recipes = built;
    recipesMemo.set(content, recipes);
  }
  return recipes;
}

/** The lowest misc place holding an unused unit of `goodType` other than `skip`, or -1. */
function unusedPlaceOf(misc: readonly (EquipmentSlot | null)[], goodType: number, skip: number): number {
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    if (slot !== skip && held != null && held.goodType === goodType && held.degreeOfUse === ZERO) return slot;
  }
  return -1;
}

/**
 * Turn every pair of unused carried goods that forms another into one unused unit of it, in the lower of
 * the two places, the other left free; a good kept to soldiers forms on a soldier alone. Repeats until no
 * pair is left, so two of each form two.
 */
export function formCarriedGoods(world: World, ctx: SystemContext, e: Entity): void {
  const recipes = recipesOf(ctx.content);
  if (recipes.length === 0) return;
  let soldier: boolean | undefined;
  for (const recipe of recipes) {
    for (;;) {
      const misc = world.tryGet(e, Equipment)?.misc;
      if (misc === undefined) return;
      const first = unusedPlaceOf(misc, recipe.parts[0], -1);
      const second = first < 0 ? -1 : unusedPlaceOf(misc, recipe.parts[1], first);
      if (second < 0) break;
      if (recipe.soldierOnly) {
        soldier ??= isSoldier(world, ctx.content, e);
        if (!soldier) break;
      }
      writeEquipSlot(world, e, 'misc', Math.min(first, second), { goodType: recipe.into, degreeOfUse: ZERO });
      writeEquipSlot(world, e, 'misc', Math.max(first, second), null);
    }
  }
}

/** The good types `goodType` is formed from in this content, or undefined when it forms from nothing. */
export function carriedPartsOf(content: ContentSet, goodType: number): readonly [number, number] | undefined {
  return recipesOf(content).find((recipe) => recipe.into === goodType)?.parts;
}
