import type { ContentSet, EquipCategory } from '@open-northland/data';
import {
  type CarriedUnit,
  Equipment,
  type EquipmentSlot,
  joinUnits,
  unitsAt,
  wornSlot,
  writeEquipSlot,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { liveUnitAt, outlastsBearer } from './wear.js';

// Bundles (`EquipClass.bundle`): a soldier's food, spices and mead packed as provisions into one place of his
// bag. Our rule, the owner's: the first of them he carries is already provisions, a bag holds one bundle at
// most, and what it has no room for lies loose in the other places until room comes up, as a unit in the
// bundle is used up.

/** A content bundle, its goods as good types. */
interface Bundle {
  readonly goodType: number;
  /** Units of each good it has room for, in the content's order. */
  readonly room: ReadonlyMap<number, number>;
  readonly soldierOnly: boolean;
}

const bundlesMemo = new WeakMap<ContentSet, readonly Bundle[]>();

/** The content's bundles; a good the content lacks is left out of them. */
function bundlesOf(content: ContentSet): readonly Bundle[] {
  let bundles = bundlesMemo.get(content);
  if (bundles === undefined) {
    const typeById = new Map(content.goods.map((good) => [good.id, good.typeId]));
    bundles = content.goods.flatMap(({ typeId, equip }) => {
      if (equip?.bundle === undefined) return [];
      const room = new Map<number, number>();
      for (const { good, units } of equip.bundle.holds) {
        const type = typeById.get(good);
        if (type !== undefined) room.set(type, units);
      }
      return [{ goodType: typeId, room, soldierOnly: equip.soldierOnly === true }];
    });
    bundlesMemo.set(content, bundles);
  }
  return bundles;
}

/** Whether `goodType` is a bundle, which lives only in a bag: no store keeps it and no tile holds it. */
export function isBundleGood(content: ContentSet, goodType: number): boolean {
  return contentIndex(content).goods.get(goodType)?.equip?.bundle !== undefined;
}

/** The most units of `goodType` one place carries: what a bundle has room for, else one. */
export function unitsPerPlace(content: ContentSet, goodType: number): number {
  return bundlesOf(content).reduce((most, bundle) => Math.max(most, bundle.room.get(goodType) ?? 1), 1);
}

const isListed = (content: ContentSet, goodType: number): boolean =>
  bundlesOf(content).some((bundle) => bundle.room.has(goodType));

/** The bundle a bearer who is a `soldier` or not packs `goodType` in; undefined when it stays loose. */
function bundleFor(content: ContentSet, goodType: number, soldier: boolean): Bundle | undefined {
  return bundlesOf(content).find((bundle) => bundle.room.has(goodType) && (soldier || !bundle.soldierOnly));
}

/** The place of `misc` that holds `bundle`, -1 for none. */
const placeOf = (misc: readonly (EquipmentSlot | null)[], bundle: Bundle): number =>
  misc.findIndex((slot) => slot?.goodType === bundle.goodType);

/** Whether the bundle in `slot` has room for one more unit of `goodType`. */
function hasRoom(bundle: Bundle, slot: EquipmentSlot | null | undefined, goodType: number): boolean {
  const packed = slot?.holds?.filter((unit) => unit.goodType === goodType).length ?? 0;
  return packed < (bundle.room.get(goodType) ?? 0);
}

/** The misc place whose bundle has room for a fresh unit of `goodType`, for a bearer who is a `soldier` or
 *  not; -1 when the unit needs a place of its own, to lie loose or to start a bundle in. */
export function packingPlaceIn(
  content: ContentSet,
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  soldier: boolean,
): number {
  const bundle = bundleFor(content, goodType, soldier);
  if (bundle === undefined) return -1;
  const place = placeOf(misc, bundle);
  return place >= 0 && hasRoom(bundle, misc[place], goodType) ? place : -1;
}

/** A place of `bundle` holding `units`, in the order the bundle lists its goods. */
function bundleSlot(bundle: Bundle, units: readonly CarriedUnit[]): EquipmentSlot {
  const order = [...bundle.room.keys()];
  const holds = [...units].sort((a, b) => order.indexOf(a.goodType) - order.indexOf(b.goodType));
  return { goodType: bundle.goodType, degreeOfUse: ZERO, holds };
}

/** Take `unit` into the bundle `e`'s bag holds. False, with the bag untouched, when none there has room for it
 *  ({@link packingPlaceIn}). */
export function packUnit(world: World, ctx: ContentContext, e: Entity, unit: CarriedUnit): boolean {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined || !isListed(ctx.content, unit.goodType)) return false;
  const bundle = bundleFor(ctx.content, unit.goodType, isSoldier(world, ctx.content, e));
  const place = bundle === undefined ? -1 : placeOf(misc, bundle);
  const there = misc[place];
  if (bundle === undefined || there == null || !hasRoom(bundle, there, unit.goodType)) return false;
  writeEquipSlot(world, e, 'misc', place, bundleSlot(bundle, [...unitsAt(there), unit]));
  return true;
}

/** Pack every loose unit of `e`'s bag a bundle takes, lowest place first: into the bundle the bag holds, or as
 *  the first of one where it lies. */
export function packBag(world: World, ctx: ContentContext, e: Entity): void {
  const places = world.tryGet(e, Equipment)?.misc.length ?? 0;
  for (let slot = 0; slot < places; slot++) {
    const misc = world.tryGet(e, Equipment)?.misc ?? [];
    const loose = misc[slot];
    if (loose == null || loose.holds !== undefined || !isListed(ctx.content, loose.goodType)) continue;
    const bundle = bundleFor(ctx.content, loose.goodType, isSoldier(world, ctx.content, e));
    if (bundle === undefined) continue;
    if (placeOf(misc, bundle) < 0) writeEquipSlot(world, e, 'misc', slot, bundleSlot(bundle, [loose]));
    else if (packUnit(world, ctx, e, loose)) writeEquipSlot(world, e, 'misc', slot, null);
  }
}

/** A bag place filled with a fresh `goodType`: a bundle comes with all it has room for, as a map or a script
 *  hands one out. */
export function freshSlot(content: ContentSet, goodType: number): EquipmentSlot {
  const bundle = bundlesOf(content).find((each) => each.goodType === goodType);
  if (bundle === undefined) return { goodType, degreeOfUse: ZERO };
  const units = [...bundle.room].flatMap(([good, room]) =>
    Array.from({ length: room }, () => ({ goodType: good, degreeOfUse: ZERO })),
  );
  return bundleSlot(bundle, units);
}

/**
 * What a unit of `goodType` fetched for misc place `slot` of `e` puts out of it: nothing where it is packed
 * with what the bag holds, the most used unit of its own good in a bundle that has no room for another, else
 * all the place holds.
 */
export function displacedFrom(
  world: World,
  ctx: SystemContext,
  e: Entity,
  slot: number,
  goodType: number,
): EquipmentSlot | null {
  const misc = world.tryGet(e, Equipment)?.misc ?? [];
  if (packingPlaceIn(ctx.content, misc, goodType, isSoldier(world, ctx.content, e)) >= 0) return null;
  const held = wornSlot(world, e, 'misc', slot);
  let same: CarriedUnit | null = null;
  for (const unit of held?.holds ?? []) {
    if (unit.goodType !== goodType) continue;
    if (same === null || unit.degreeOfUse > same.degreeOfUse) same = unit;
  }
  return same ?? held;
}

/** Put the loose `unit` in misc place `slot` of `e` in the stead of `displaced` ({@link displacedFrom}), a unit
 *  of a bundle there or all the place holds. */
export function replaceInBag(
  world: World,
  e: Entity,
  slot: number,
  displaced: EquipmentSlot | null,
  unit: CarriedUnit,
): void {
  const held = wornSlot(world, e, 'misc', slot);
  const at = displaced === null ? -1 : (held?.holds?.indexOf(displaced) ?? -1);
  writeEquipSlot(
    world,
    e,
    'misc',
    slot,
    held?.holds === undefined || at < 0
      ? unit
      : { ...held, holds: held.holds.map((each, i) => (i === at ? unit : each)) },
  );
}

/** The unit that goes onto its bearer's back, for a store to take, when `held` is taken off: the one it holds,
 *  if that {@link outlastsBearer}. Null for a bundle of several, which are set down at his feet instead. */
export function unitCarriedOff(content: ContentSet, held: EquipmentSlot): CarriedUnit | null {
  const [unit, ...others] = unitsAt(held);
  return unit !== undefined && others.length === 0 && outlastsBearer(content, unit) ? unit : null;
}

/**
 * Pour the opened `unit` into the opened one of its good `e` wears in `group`, or carries in any place of his
 * bag, as two opened ones join in a store ({@link joinUnits}): our rule, the owner's. Returns what is left of
 * `unit` once the other is whole, null when nothing is, and `unit` itself when he has none to fill up.
 */
export function topUpWorn(
  world: World,
  e: Entity,
  group: EquipCategory,
  unit: CarriedUnit,
): CarriedUnit | null {
  if (unit.degreeOfUse === ZERO) return unit;
  const places = group === 'misc' ? (world.tryGet(e, Equipment)?.misc.length ?? 0) : 1;
  for (let place = 0; place < places; place++) {
    const opened = liveUnitAt(wornSlot(world, e, group, place), unit.goodType);
    if (opened === undefined || opened.degreeOfUse === ZERO) continue;
    const { goodType } = unit;
    const joined = joinUnits(
      { amount: 1, degreeOfUse: opened.degreeOfUse },
      { amount: 1, degreeOfUse: unit.degreeOfUse },
    );
    const spare = joined.amount > 1;
    const filled = { goodType, degreeOfUse: spare ? ZERO : joined.degreeOfUse };
    if (group === 'misc') replaceInBag(world, e, place, opened, filled);
    else writeEquipSlot(world, e, group, place, filled);
    return spare ? { goodType, degreeOfUse: joined.degreeOfUse } : null;
  }
  return unit;
}
