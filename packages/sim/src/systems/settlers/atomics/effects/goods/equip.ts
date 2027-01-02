import type { EquipCategory } from '@open-northland/data';
import {
  type EquipmentSlot,
  EquipOrder,
  ensureEquipment,
  openedDegreeAt,
  ownerOf,
  PickupClaim,
  recordGearDiscarded,
  recordGoodsShared,
  unitsAt,
  wornSlot,
  writeEquipSlot,
} from '../../../../../components/index.js';
import { ZERO } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import type { SystemContext } from '../../../../context.js';
import {
  displacedFrom,
  outlastsBearer,
  packBag,
  packUnit,
  replaceInBag,
  startMending,
  topUpWorn,
  unitCarriedOff,
} from '../../../../equipment/index.js';
import { exportedGoodForm } from '../../../../readviews/food.js';

import { accessibleStockAmounts, setAccessibleStockAmount } from '../../../../stores/index.js';
import { cappedByStorageMinimum } from '../../../targets/stores/storage-reserve.js';
import { addCarry } from './carry.js';
import { reapEmptyLoosePile, setDownAtFeet } from './piles.js';
import { pileupIntoStore } from './transfer.js';
import { unwieldWeapon, wieldWeaponGood } from './weapon-class.js';

/** An equip errand lifts one unit into one slot, the amount its fetch claims at the source. */
export const EQUIP_FETCH_UNITS = 1;

// Take-off rule, ours: a unit taken off or swapped out goes back to a store with its wear, and a nearly spent
// one is lost (`outlastsBearer`). The original loses every part-used one, manual p. 27: "Partly used items
// (potions, shoes, ...) you drop are lost." A bundle of several units never leaves the bag whole: they are set
// down at the settler's feet, each by itself.

/** Shed what no store takes back: each unit of a bundle is set down at the settler's feet, a nearly spent one
 *  is destroyed and counted consumed. */
function shedTakenOff(world: World, ctx: SystemContext, settler: Entity, slot: EquipmentSlot): void {
  for (const unit of unitsAt(slot)) {
    if (outlastsBearer(ctx.content, unit)) setDownAtFeet(world, settler, unit);
    else recordGearDiscarded(world, ownerOf(world, settler), unit.goodType);
  }
}

/** Advance the settler's live equip errand to `stage` (a raced/cancelled order is simply absent). */
function advanceOrder(world: World, settler: Entity, stage: 'stow' | 'return'): void {
  const order = world.tryMut(settler, EquipOrder);
  if (order !== undefined) order.stage = stage;
}

/**
 * Resolve one completed `equip`: move one unit of `goodType` out of `from`'s accessible inventory straight
 * into the settler's equipment slot, or into the bundle it is packed in, which may be another place; the
 * source's opened unit goes once no whole one is left, and fills up the opened one of its good the settler
 * has ({@link topUpWorn}) before it takes a place of its own. A dish is worn as the edible it becomes
 * ({@link exportedGoodForm}). A swapped-out good lands on the back for the errand's stow step, a nearly spent
 * one is destroyed by the take-off rule and the units of a bundle of several are set down
 * ({@link displacedFrom} says what a bag good swaps out). A source gone or emptied since the
 * planner chose it wears nothing and the errand re-searches. The settler reached here empty-handed, so
 * {@link addCarry} cannot throw on a foreign load. Its pickup claim on the store ends here either way.
 */
export function equipFromStore(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  from: Entity,
  goodType: number,
  group: EquipCategory,
  slot: number,
): void {
  world.remove(settler, PickupClaim);
  const stock = accessibleStockAmounts(world, from);
  if (stock === undefined) return;
  const have = stock.get(goodType) ?? 0;
  if (
    cappedByStorageMinimum(world, ctx, from, goodType, Math.min(EQUIP_FETCH_UNITS, have)) < EQUIP_FETCH_UNITS
  ) {
    return;
  }
  const worn = exportedGoodForm(ctx, goodType);
  const previous =
    group === 'misc' ? displacedFrom(world, ctx, settler, slot, worn) : wornSlot(world, settler, group, slot);
  const degreeOfUse = have === EQUIP_FETCH_UNITS ? openedDegreeAt(world, from, goodType) : ZERO;
  if (degreeOfUse > ZERO && previous?.goodType === worn && previous.degreeOfUse === ZERO) return;
  setAccessibleStockAmount(world, from, goodType, have - EQUIP_FETCH_UNITS);
  recordGoodsShared(world, ownerOf(world, from), ownerOf(world, settler), goodType, EQUIP_FETCH_UNITS);
  reapEmptyLoosePile(world, from);
  ensureEquipment(world, settler);
  const fetched = { goodType: worn, degreeOfUse };
  const unit = topUpWorn(world, settler, group, fetched);
  if (unit === null) {
    recordGearDiscarded(world, ownerOf(world, settler), worn); // two opened units made one
    advanceOrder(world, settler, 'return');
    return;
  }
  if (group === 'misc' && packUnit(world, ctx, settler, unit)) {
    advanceOrder(world, settler, 'return'); // the addressed place keeps what it holds
    return;
  }
  if (unit !== fetched && previous !== null) {
    addCarry(world, settler, unit.goodType, EQUIP_FETCH_UNITS, unit.degreeOfUse); // what filling up left over
    advanceOrder(world, settler, 'stow');
    return;
  }
  if (group === 'weapon') wieldWeaponGood(world, ctx, settler, worn);
  else if (group === 'misc') replaceInBag(world, settler, slot, previous, unit);
  else writeEquipSlot(world, settler, group, slot, unit);
  const stowed = previous === null ? null : unitCarriedOff(ctx.content, previous);
  if (stowed !== null) addCarry(world, settler, stowed.goodType, 1, stowed.degreeOfUse);
  else if (previous !== null) shedTakenOff(world, ctx, settler, previous);
  if (group === 'misc') {
    packBag(world, ctx, settler); // the unit itself may start a bundle
    startMending(world, ctx, settler); // a settler already wounded starts the healing it has just taken
  }
  advanceOrder(world, settler, stowed === null ? 'return' : 'stow');
}

/**
 * Resolve one completed `unequip`: take the good in the addressed slot off. A nearly spent unit is destroyed
 * where the settler stands by the take-off rule, and what a bundle of several holds is set down there; any other
 * deposits into `sink`, capacity-capped, with any overflow left on the back for the stow leg. A null `sink`
 * leaves the whole unit on the back.
 */
export function unequipWornGood(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  group: EquipCategory,
  slot: number,
  sink: Entity | null,
): void {
  const previous = wornSlot(world, settler, group, slot);
  if (previous === null) return;
  // An armed class never stays weaponless.
  if (group === 'weapon') unwieldWeapon(world, ctx, settler);
  else writeEquipSlot(world, settler, group, slot, null);
  if (group === 'misc') packBag(world, ctx, settler); // loose units may start a bundle where one was
  const stowed = unitCarriedOff(ctx.content, previous);
  if (stowed === null) {
    shedTakenOff(world, ctx, settler, previous);
    advanceOrder(world, settler, 'return');
    return;
  }
  addCarry(world, settler, stowed.goodType, 1, stowed.degreeOfUse);
  if (sink !== null) pileupIntoStore(world, ctx, settler, sink);
  // Stow either way: emptied hands fall through to return, a leftover re-plans the deposit.
  advanceOrder(world, settler, 'stow');
}
