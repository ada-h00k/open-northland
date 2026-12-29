import type { ContentSet } from '@open-northland/data';
import {
  Equipment,
  type EquipmentSlot,
  GEAR_SLOT_UNITS,
  ownerOf,
  recordGoods,
  writeEquipSlot,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { type Fixed, fx, ONE, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { outlastsBearer, usesLeftOf, wearStepOf } from './wear.js';

// Carried goods that form another (`EquipClass.formedFrom`): a soldier's plain food and mead, or food and
// spices, become one unit of provisions; only a soldier holds the food. A formed good lives only in a bag
// ({@link unitSetDownFrom}).
// Our rule: a place holding one part is a place for the other, which forms the good there as it is taken
// ({@link formWithHeldPart}), so the two need one place; a bag filled whole forms its pairs ({@link formCarriedGoods}).

/** One pair of goods and the formed good it makes, as good types. */
interface CarriedRecipe {
  readonly into: number;
  readonly parts: readonly [number, number];
  readonly soldierOnly: boolean;
  /** Whether an opened part forms too (`formsFromOpened`). */
  readonly opened: boolean;
  /** The formed good's rated uses, which a unit formed with an opened part holds in that part's share. */
  readonly uses: number;
}

interface CarriedForms {
  /** Every pair, by formed good in `goods` order, then in `formedFrom` order. */
  readonly recipes: readonly CarriedRecipe[];
  /** A formed good's type to the type an unused unit becomes when set down (`setsDownAs`). */
  readonly setsDownAs: ReadonlyMap<number, number>;
}

const formsMemo = new WeakMap<ContentSet, CarriedForms>();

/** The content's formed goods; a pair naming a good the content lacks is left out. */
function formsOf(content: ContentSet): CarriedForms {
  let forms = formsMemo.get(content);
  if (forms === undefined) {
    const typeById = new Map(content.goods.map((good) => [good.id, good.typeId]));
    const recipes: CarriedRecipe[] = [];
    const setsDownAs = new Map<number, number>();
    for (const good of content.goods) {
      const equip = good.equip;
      if (equip?.formedFrom === undefined) continue;
      for (const [firstId, secondId] of equip.formedFrom) {
        const first = typeById.get(firstId);
        const second = typeById.get(secondId);
        if (first === undefined || second === undefined) continue;
        recipes.push({
          into: good.typeId,
          parts: [first, second],
          soldierOnly: equip.soldierOnly === true,
          opened: equip.formsFromOpened === true,
          uses: equip.uses ?? 0,
        });
      }
      const leaves = equip.setsDownAs === undefined ? undefined : typeById.get(equip.setsDownAs);
      if (leaves !== undefined) setsDownAs.set(good.typeId, leaves);
    }
    forms = { recipes, setsDownAs };
    formsMemo.set(content, forms);
  }
  return forms;
}

function recipesOf(content: ContentSet): readonly CarriedRecipe[] {
  return formsOf(content).recipes;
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

/** The uses of a unit of `recipe` formed with `part`: all of them for an unused or unrated part, else the
 *  share of its rated uses the part has left, rounded up (a 4-sip mead with 3 or 4 sips left forms both
 *  portions of provisions, with 1 or 2 one). */
function usesWith(ctx: SystemContext, recipe: CarriedRecipe, part: EquipmentSlot): number {
  const rated = contentIndex(ctx.content).goods.get(part.goodType)?.equip?.uses;
  if (part.degreeOfUse === ZERO || rated === undefined) return recipe.uses;
  return Math.ceil((usesLeftOf(rated, part.degreeOfUse) * recipe.uses) / rated);
}

/** Count the part spent as `recipe` formed in `e`'s bag consumed: the drink, which setting the formed good
 *  down does not give back. The part it gives back counts as the formed good is used up. */
function recordFormed(world: World, content: ContentSet, e: Entity, recipe: CarriedRecipe): void {
  const kept = formsOf(content).setsDownAs.get(recipe.into);
  for (const part of recipe.parts) {
    if (part !== kept) recordGoods(world, ownerOf(world, e), 'goodsConsumed', part, GEAR_SLOT_UNITS);
  }
}

/** Percent of the food bar the food in a formed unit of `goodType` gives a soldier who eats it by itself; 0
 *  for a good no food is formed into. */
export function carriedMealPct(content: ContentSet, goodType: number): number {
  const kept = formsOf(content).setsDownAs.get(goodType);
  if (kept === undefined) return 0;
  return contentIndex(content).goods.get(kept)?.equip?.restorePct?.hunger ?? 0;
}

/** The degree of use of a unit of `recipe` formed from `first` and `second`: unused from unused parts, else
 *  holding the fewer uses either part allows. */
function formedDegree(
  ctx: SystemContext,
  recipe: CarriedRecipe,
  first: EquipmentSlot,
  second: EquipmentSlot,
): Fixed {
  if (first.degreeOfUse === ZERO && second.degreeOfUse === ZERO) return ZERO;
  const uses = Math.min(usesWith(ctx, recipe, first), usesWith(ctx, recipe, second));
  return degreeWithUsesLeft(ctx, recipe.into, uses);
}

/**
 * Turn every pair of carried goods that forms another into one unit of it, in the lower of the two places,
 * the other left free; a good kept to soldiers forms on a soldier alone. Unused parts go first and form an
 * unused unit; an opened part forms only under `formsFromOpened`, a unit holding the share of its rated uses
 * that the part has left of its own, rounded up. Repeats until no pair is left, so two of each form two.
 */
export function formCarriedGoods(world: World, ctx: SystemContext, e: Entity): void {
  const recipes = recipesOf(ctx.content);
  if (recipes.length === 0) return;
  let soldier: boolean | undefined;
  for (const recipe of recipes) {
    for (;;) {
      const misc = world.tryGet(e, Equipment)?.misc;
      if (misc === undefined) return;
      const first = partPlaceOf(misc, recipe.parts[0], -1, recipe.opened);
      const second = first < 0 ? -1 : partPlaceOf(misc, recipe.parts[1], first, recipe.opened);
      const a = misc[first];
      const b = misc[second];
      if (a == null || b == null) break;
      if (recipe.soldierOnly) {
        soldier ??= isSoldier(world, ctx.content, e);
        if (!soldier) break;
      }
      const degreeOfUse = formedDegree(ctx, recipe, a, b);
      writeEquipSlot(world, e, 'misc', Math.min(first, second), { goodType: recipe.into, degreeOfUse });
      writeEquipSlot(world, e, 'misc', Math.max(first, second), null);
      recordFormed(world, ctx.content, e, recipe);
    }
  }
}

/** The recipe a unit of `goodType`, `opened` or whole, forms with a part held in `misc`, and that part's
 *  place, for a bearer who is a `soldier` or not; undefined when no held part waits for it. */
function heldPartFor(
  content: ContentSet,
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  soldier: boolean,
  opened: boolean,
): { readonly recipe: CarriedRecipe; readonly place: number } | undefined {
  for (const recipe of recipesOf(content)) {
    if ((recipe.soldierOnly && !soldier) || (opened && !recipe.opened)) continue;
    const [first, second] = recipe.parts;
    const other = first === goodType ? second : second === goodType ? first : undefined;
    if (other === undefined) continue;
    const place = partPlaceOf(misc, other, -1, recipe.opened);
    if (place >= 0) return { recipe, place };
  }
  return undefined;
}

/** The misc place a fresh unit of `goodType` would form a good in, with the part held there, for a bearer
 *  who is a `soldier` or not; -1 when no held part waits for it. */
export function formingPlaceIn(
  content: ContentSet,
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  soldier: boolean,
): number {
  return heldPartFor(content, misc, goodType, soldier, false)?.place ?? -1;
}

/** Take `unit` into `e`'s bag by forming it with a held part in that part's place ({@link formingPlaceIn}).
 *  False, with the bag untouched, when no held part waits for it. */
export function formWithHeldPart(world: World, ctx: SystemContext, e: Entity, unit: EquipmentSlot): boolean {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined || recipesOf(ctx.content).length === 0) return false;
  const held = heldPartFor(
    ctx.content,
    misc,
    unit.goodType,
    isSoldier(world, ctx.content, e),
    unit.degreeOfUse > ZERO,
  );
  if (held === undefined) return false;
  const part = misc[held.place];
  if (part == null) return false;
  const degreeOfUse = formedDegree(ctx, held.recipe, unit, part);
  writeEquipSlot(world, e, 'misc', held.place, { goodType: held.recipe.into, degreeOfUse });
  recordFormed(world, ctx.content, e, held.recipe);
  return true;
}

/**
 * What a worn or carried unit leaves when it is set down, or null when it is lost: the unit as it is while it
 * {@link outlastsBearer}. A good formed in a bag, which no store keeps and no tile holds, leaves what an unused
 * unit of it becomes (`setsDownAs`), and nothing once a part of it is used.
 */
export function unitSetDownFrom(content: ContentSet, held: EquipmentSlot): EquipmentSlot | null {
  if (!formsInBag(content, held.goodType)) return outlastsBearer(content, held) ? held : null;
  const leaves = held.degreeOfUse > ZERO ? undefined : formsOf(content).setsDownAs.get(held.goodType);
  return leaves === undefined ? null : { goodType: leaves, degreeOfUse: ZERO };
}

/** Whether a unit taken off goes onto its bearer's back, for a store to take: one that {@link outlastsBearer}
 *  and that a store keeps. */
export function isCarriedOff(content: ContentSet, held: EquipmentSlot): boolean {
  return !formsInBag(content, held.goodType) && outlastsBearer(content, held);
}

/** `units` by good with those of a good formed in a bag moved onto the good it sets down as: what it is
 *  counted as outside the bag. */
export function foldFormedGoods(
  content: ContentSet,
  units: ReadonlyMap<number, number>,
): Map<number, number> {
  const { setsDownAs } = formsOf(content);
  const folded = new Map<number, number>();
  for (const [good, amount] of units) {
    const counted = setsDownAs.get(good) ?? good;
    folded.set(counted, (folded.get(counted) ?? 0) + amount);
  }
  return folded;
}

/** Whether `goodType` is formed in a bag and lives only there. */
export function formsInBag(content: ContentSet, goodType: number): boolean {
  return contentIndex(content).goods.get(goodType)?.equip?.formedFrom !== undefined;
}
