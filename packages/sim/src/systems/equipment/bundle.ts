import type { ContentSet } from '@open-northland/data';
import {
  type CarriedUnit,
  Equipment,
  type EquipmentSlot,
  unitsAt,
  wornSlot,
  writeEquipSlot,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { isSoldier } from '../readviews/people/roles.js';
import { outlastsBearer } from './wear.js';

// Bundles (`EquipClass.bundle`): a soldier's food, spices and mead packed as provisions into one place of his
// bag. Our rule, the owner's: a bag holds one bundle at most, and what it has no room for lies loose in the
// other places until room comes up, as a unit in the bundle is used up.

/** A content bundle, its goods as good types. */
interface Bundle {
  readonly goodType: number;
  readonly base: number;
  /** Units of each good it has room for, in the content's order. */
  readonly room: ReadonlyMap<number, number>;
  readonly soldierOnly: boolean;
}

const bundlesMemo = new WeakMap<ContentSet, readonly Bundle[]>();

/** The content's bundles; one whose base the content lacks is left out, as is a good it lacks. */
function bundlesOf(content: ContentSet): readonly Bundle[] {
  let bundles = bundlesMemo.get(content);
  if (bundles === undefined) {
    const typeById = new Map(content.goods.map((good) => [good.id, good.typeId]));
    bundles = content.goods.flatMap(({ typeId, equip }) => {
      const base = equip?.bundle === undefined ? undefined : typeById.get(equip.bundle.base);
      if (equip?.bundle === undefined || base === undefined) return [];
      const room = new Map<number, number>();
      for (const { good, units } of equip.bundle.holds) {
        const type = typeById.get(good);
        if (type !== undefined) room.set(type, units);
      }
      return [{ goodType: typeId, base, room, soldierOnly: equip.soldierOnly === true }];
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

/** Where a unit joins a bundle: the bundle, and the place that holds it or the loose unit it starts with. */
interface Packing {
  readonly bundle: Bundle;
  readonly slot: number;
}

/** The {@link Packing} of one more unit of `goodType` into `misc`, for a bearer who is a `soldier` or not;
 *  undefined when it stays loose. `from` is the place the unit itself lies in, when it is in the bag. */
function packingFor(
  content: ContentSet,
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  soldier: boolean,
  from = -1,
): Packing | undefined {
  for (const bundle of bundlesOf(content)) {
    const room = bundle.room.get(goodType);
    if (room === undefined || (bundle.soldierOnly && !soldier)) continue;
    const held = misc.findIndex((slot) => slot?.goodType === bundle.goodType);
    if (held >= 0) {
      const packed = misc[held]?.holds?.filter((unit) => unit.goodType === goodType).length ?? 0;
      if (packed < room) return { bundle, slot: held };
      continue;
    }
    const slot = misc.findIndex(
      (loose, place) =>
        loose !== null &&
        place !== from &&
        bundle.room.has(loose.goodType) &&
        (loose.goodType === bundle.base || goodType === bundle.base) &&
        (loose.goodType !== goodType || room > 1),
    );
    if (slot >= 0) return { bundle, slot };
  }
  return undefined;
}

/** The misc place a fresh unit of `goodType` would be packed in, for a bearer who is a `soldier` or not: that
 *  of a bundle with room for it, or of a loose unit it starts one with; -1 when it would lie loose. */
export function packingPlaceIn(
  content: ContentSet,
  misc: readonly (EquipmentSlot | null)[],
  goodType: number,
  soldier: boolean,
): number {
  return packingFor(content, misc, goodType, soldier)?.slot ?? -1;
}

/** A place of `bundle` holding `units`, in the order the bundle lists its goods. */
function bundleSlot(bundle: Bundle, units: readonly CarriedUnit[]): EquipmentSlot {
  const order = [...bundle.room.keys()];
  const holds = [...units].sort((a, b) => order.indexOf(a.goodType) - order.indexOf(b.goodType));
  return { goodType: bundle.goodType, degreeOfUse: ZERO, holds };
}

/** Take `unit` into `e`'s bag as part of a bundle ({@link packingPlaceIn}). False, with the bag untouched,
 *  when it would lie loose. */
export function packUnit(world: World, ctx: SystemContext, e: Entity, unit: CarriedUnit): boolean {
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined || !isListed(ctx.content, unit.goodType)) return false;
  const into = packingFor(ctx.content, misc, unit.goodType, isSoldier(world, ctx.content, e));
  const there = into === undefined ? null : misc[into.slot];
  if (into === undefined || there == null) return false;
  writeEquipSlot(world, e, 'misc', into.slot, bundleSlot(into.bundle, [...unitsAt(there), unit]));
  packBag(world, ctx, e); // a bundle just started takes in the other loose units
  return true;
}

/** Pack every loose unit of `e`'s bag a bundle takes, lowest place first, each place it leaves free. */
export function packBag(world: World, ctx: SystemContext, e: Entity): void {
  let soldier: boolean | undefined;
  for (let slot = 0; ; slot++) {
    const misc = world.tryGet(e, Equipment)?.misc;
    if (misc === undefined || slot >= misc.length) return;
    const loose = misc[slot];
    if (loose == null || loose.holds !== undefined || !isListed(ctx.content, loose.goodType)) continue;
    soldier ??= isSoldier(world, ctx.content, e);
    const into = packingFor(ctx.content, misc, loose.goodType, soldier, slot);
    const there = into === undefined ? null : misc[into.slot];
    if (into === undefined || there == null) continue;
    // A bundle keeps its place; one just started takes the lower of its two.
    const place = there.holds === undefined ? Math.min(slot, into.slot) : into.slot;
    writeEquipSlot(world, e, 'misc', place, bundleSlot(into.bundle, [...unitsAt(there), loose]));
    writeEquipSlot(world, e, 'misc', place === slot ? into.slot : slot, null);
    slot = -1; // the new bundle may take in a unit already passed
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

/** Whether what is taken off goes onto its bearer's back, for a store to take: one unit that
 *  {@link outlastsBearer}. What a bundle holds is set down at his feet instead. */
export function isCarriedOff(content: ContentSet, held: EquipmentSlot): boolean {
  return held.holds === undefined && outlastsBearer(content, held);
}
