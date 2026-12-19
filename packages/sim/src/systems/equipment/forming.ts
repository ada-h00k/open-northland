import type { ContentSet } from '@open-northland/data';
import { Equipment, type EquipmentSlot, writeEquipSlot } from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { type Fixed, fx, ONE, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { wearStepOf } from './wear.js';

// Carried goods that form another (`EquipClass.formedFrom`): a soldier's plain food and mead become one unit
// of provisions. Run wherever a misc place is filled; only a soldier holds the food. A formed good lives only
// in a bag ({@link goodsSetDownFrom}).

/** One formed good and the two goods it is made of, as good types. */
interface CarriedRecipe {
  readonly into: number;
  readonly parts: readonly [number, number];
  readonly soldierOnly: boolean;
  /** The uses a unit formed with an opened part holds; undefined when only unused parts form. */
  readonly openedUses: number | undefined;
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
        openedUses: good.equip?.formedOpenedUses,
      });
    }
    recipes = built;
    recipesMemo.set(content, recipes);
  }
  return recipes;
}

/** The misc place of a unit of `goodType` that may form, other than `skip`, or -1: the lowest unused one,
 *  else, when `opened` may form too, the lowest opened one. */
function partPlaceOf(
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  skip: number,
  opened: boolean,
): number {
  let openedPlace = -1;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    if (slot === skip || held == null || held.goodType !== goodType || held.degreeOfUse >= ONE) continue;
    if (held.degreeOfUse === ZERO) return slot;
    if (opened && openedPlace < 0) openedPlace = slot;
  }
  return openedPlace;
}

/** The degree of use of a unit of `goodType` with `left` of its rated uses to go. */
function degreeWithUsesLeft(ctx: SystemContext, goodType: number, left: number): Fixed {
  const ahead = fx.mulInt(wearStepOf(ctx, goodType), left);
  return ahead >= ONE ? ZERO : fx.sub(ONE, ahead);
}

/**
 * Turn every pair of carried goods that forms another into one unit of it, in the lower of the two places,
 * the other left free; a good kept to soldiers forms on a soldier alone. Unused parts go first and form an
 * unused unit; an opened part forms one holding the recipe's `formedOpenedUses`, or does not form without
 * it. Repeats until no pair is left, so two of each form two.
 */
export function formCarriedGoods(world: World, ctx: SystemContext, e: Entity): void {
  const recipes = recipesOf(ctx.content);
  if (recipes.length === 0) return;
  let soldier: boolean | undefined;
  for (const recipe of recipes) {
    const opened = recipe.openedUses !== undefined;
    for (;;) {
      const misc = world.tryGet(e, Equipment)?.misc;
      if (misc === undefined) return;
      const first = partPlaceOf(misc, recipe.parts[0], -1, opened);
      const second = first < 0 ? -1 : partPlaceOf(misc, recipe.parts[1], first, opened);
      if (second < 0) break;
      if (recipe.soldierOnly) {
        soldier ??= isSoldier(world, ctx.content, e);
        if (!soldier) break;
      }
      const whole = misc[first]?.degreeOfUse === ZERO && misc[second]?.degreeOfUse === ZERO;
      const degreeOfUse =
        whole || recipe.openedUses === undefined
          ? ZERO
          : degreeWithUsesLeft(ctx, recipe.into, recipe.openedUses);
      writeEquipSlot(world, e, 'misc', Math.min(first, second), { goodType: recipe.into, degreeOfUse });
      writeEquipSlot(world, e, 'misc', Math.max(first, second), null);
    }
  }
}

/**
 * The goods a carried unit leaves when it is set down: nothing for a part-used unit, the two parts of an
 * unused unit of a good formed in a bag, which no store keeps and no tile holds, else the unit itself.
 */
export function goodsSetDownFrom(content: ContentSet, held: EquipmentSlot): readonly number[] {
  if (held.degreeOfUse > ZERO) return [];
  return formedPartsOf(content, held.goodType) ?? [held.goodType];
}

/** The good types `goodType` is formed from in this content, or undefined when it forms from nothing. */
function formedPartsOf(content: ContentSet, goodType: number): readonly [number, number] | undefined {
  return recipesOf(content).find((recipe) => recipe.into === goodType)?.parts;
}

/** Whether `goodType` is formed in a bag and lives only there. */
export function formsInBag(content: ContentSet, goodType: number): boolean {
  return contentIndex(content).goods.get(goodType)?.equip?.formedFrom !== undefined;
}
