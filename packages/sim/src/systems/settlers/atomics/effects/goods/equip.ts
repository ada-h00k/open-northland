import type { EquipCategory } from '@open-northland/data';
import {
  type EquipmentSlot,
  EquipOrder,
  ensureEquipment,
  ownerOf,
  PickupClaim,
  recordGearDiscarded,
  recordGoodsShared,
  wornSlot,
  writeEquipSlot,
} from '../../../../../components/index.js';
import { fx } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import type { SystemContext } from '../../../../context.js';
import { formsInBag, formWithHeldPart, goodsSetDownFrom, startMending } from '../../../../equipment/index.js';
import { exportedGoodForm } from '../../../../readviews/food.js';

/** An equip errand lifts one unit into one slot, the amount its fetch claims at the source. */
export const EQUIP_FETCH_UNITS = 1;

import { accessibleStockAmounts, setAccessibleStockAmount } from '../../../../stores/index.js';
import { cappedByStorageMinimum } from '../../../targets/stores/storage-reserve.js';
import { addCarry } from './carry.js';
import { reapEmptyLoosePile, setDownAtFeet } from './piles.js';
import { pileupIntoStore } from './transfer.js';
import { unwieldWeapon, wieldWeaponGood } from './weapon-class.js';
import { isUsed } from './wear.js';

// Take-off rule: a part-used unit is destroyed when it is taken off or swapped out, a fresh one survives.
// Source basis, the game manual p. 27: "Partly used items (potions, shoes, ...) you drop are lost. Unused
// items such as weapons, armour and amulets can be used again." Our rule: a good formed in a bag never
// leaves it whole, so an unused unit is set down at the settler's feet as its set-down good (`setsDownAs`).

/** Shed a unit taken off for good: a part-used one is destroyed and counted consumed, one formed in a bag
 *  is set down at the settler's feet as its set-down good. */
function shedTakenOff(world: World, ctx: SystemContext, settler: Entity, unit: EquipmentSlot): void {
  const parts = goodsSetDownFrom(ctx.content, unit);
  if (parts.length === 0) recordGearDiscarded(world, ownerOf(world, settler), unit.goodType);
  else setDownAtFeet(world, ctx, settler, parts);
}

/** Advance the settler's live equip errand to `stage` (a raced/cancelled order is simply absent). */
function advanceOrder(world: World, settler: Entity, stage: 'stow' | 'return'): void {
  const order = world.tryMut(settler, EquipOrder);
  if (order !== undefined) order.stage = stage;
}

/**
 * Resolve one completed `equip`: move one unit of `goodType` out of `from`'s accessible inventory straight
 * into the settler's equipment slot, or into the misc place of a held part it forms a good with. A dish is
 * worn as the edible it becomes ({@link exportedGoodForm}). A still-fresh
 * swapped-out good lands on the back for the errand's stow step, a part-used one is destroyed by the
 * take-off rule and one formed in a bag is set down as its set-down good. A source gone or emptied since the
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
  setAccessibleStockAmount(world, from, goodType, have - EQUIP_FETCH_UNITS);
  recordGoodsShared(world, ownerOf(world, from), ownerOf(world, settler), goodType, EQUIP_FETCH_UNITS);
  reapEmptyLoosePile(world, from);
  ensureEquipment(world, settler);
  const worn = exportedGoodForm(ctx, goodType);
  if (group === 'misc' && formWithHeldPart(world, ctx, settler, worn)) {
    advanceOrder(world, settler, 'return'); // the addressed place keeps what it holds
    return;
  }
  const previous = wornSlot(world, settler, group, slot);
  if (group === 'weapon') wieldWeaponGood(world, ctx, settler, worn);
  else writeEquipSlot(world, settler, group, slot, { goodType: worn, degreeOfUse: fx.fromInt(0) });
  const stows = previous !== null && !isUsed(previous) && !formsInBag(ctx.content, previous.goodType);
  if (stows) addCarry(world, settler, previous.goodType, 1);
  else if (previous !== null) shedTakenOff(world, ctx, settler, previous);
  // A settler already wounded starts the balm it has just taken.
  if (group === 'misc') startMending(world, ctx, settler);
  advanceOrder(world, settler, stows ? 'stow' : 'return');
}

/**
 * Resolve one completed `unequip`: take the good in the addressed slot off. A part-used unit is destroyed
 * where the settler stands by the take-off rule, and one formed in a bag is set down there as its set-down
 * good; a fresh one deposits into `sink`, capacity-capped, with any overflow left on the back for the stow
 * leg. A null `sink` leaves the whole unit on the back.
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
  if (isUsed(previous) || formsInBag(ctx.content, previous.goodType)) {
    shedTakenOff(world, ctx, settler, previous);
    advanceOrder(world, settler, 'return');
    return;
  }
  addCarry(world, settler, previous.goodType, 1);
  if (sink !== null) pileupIntoStore(world, ctx, settler, sink);
  // Stow either way: emptied hands fall through to return, a leftover re-plans the deposit.
  advanceOrder(world, settler, 'stow');
}
