import {
  addStockUnits,
  Carrying,
  DeliveryFlag,
  openedDegreeAt,
  openedUnitsAt,
  ownerOf,
  PickupClaim,
  recordBuildingOutput,
  recordFoodCooked,
  recordGearDiscarded,
  recordGoods,
  recordGoodsShared,
  Stockpile,
  setStockAmount,
  wholeUnitsIn,
} from '../../../../../components/index.js';
import { ZERO } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import type { SystemContext } from '../../../../context.js';
import { holdsSiteClaim, isSoloSite } from '../../../../economy/site-claim.js';
import {
  actionHomeQualityFor,
  depositHomeQuality,
  spendHomeQuality,
} from '../../../../family/home-quality.js';
import { isFood } from '../../../../readviews/index.js';
import {
  accessibleStockAmounts,
  bankedSlot,
  setAccessibleStockAmount,
  shelvesOpened,
} from '../../../../stores/index.js';
import { carriedGoodForm } from '../../../drives/economy/delivery-targets.js';
import { cappedByStorageMinimum } from '../../../targets/stores/storage-reserve.js';
import { addCarry, dropCarryAtOwnTile, shrinkCarry } from './carry.js';
import { reapEmptyLoosePile } from './piles.js';

/** The food units crockery adds to one delivery into a home's larder. */
export const CROCKERY_BONUS_UNITS = 1;

/** The units one bend of a pickup lifts off a store or a pile: hands that take more bend again for each
 *  further unit. Owner ruling for a nation's pair carry. */
export const PICKUP_BEND_UNITS = 1;

/**
 * Move up to `amount` of `goodType` from the source's {@link Stockpile} onto the settler's back, capped by
 * what is left there. The amount is conserved but the identity is not: a dish lands on the back as the
 * edible it becomes in this settler's hands ({@link carriedGoodForm}), so the bakery loses one bread and the
 * carrier holds one `food_simple`. A null `from` is a sourceless pickup. The settler's pickup claim ends
 * here, whatever was left to take. Only an `opened` lift takes the source's part-used unit, after the whole
 * ones, so whoever would use it up as a whole one leaves it lying even when the last whole one went first.
 */
export function pickupFromStore(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  from: Entity | null,
  goodType: number,
  amount: number,
  opened = false,
): void {
  world.remove(settler, PickupClaim);
  liftOffStore(world, ctx, settler, from, goodType, amount, opened);
}

/**
 * Resolve one bend of a completed `pickup`: {@link pickupFromStore} of at most {@link PICKUP_BEND_UNITS},
 * a sourceless pickup whole. Returns the units still to lift when `bendAgain` lets another bend follow, the
 * source can give it and the settler's claim still holds a unit there, else 0. A zero claim naming a
 * self-filling house holds none, so its next unit goes to whoever bends first, as its first one does. The
 * claim shrinks by the bend's units while another follows.
 */
export function pickupBend(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  from: Entity | null,
  goodType: number,
  amount: number,
  bendAgain: boolean,
  opened = false,
): number {
  if (from === null) {
    pickupFromStore(world, ctx, settler, from, goodType, amount);
    return 0;
  }
  const claim = world.tryGet(settler, PickupClaim);
  const claimed =
    claim !== undefined && claim.source === from && claim.goodType === goodType ? claim.amount : null;
  const have =
    (accessibleStockAmounts(world, from)?.get(goodType) ?? 0) -
    (opened ? 0 : openedUnitsAt(world, from, goodType));
  const moved = liftOffStore(
    world,
    ctx,
    settler,
    from,
    goodType,
    Math.min(amount, PICKUP_BEND_UNITS),
    opened,
  );
  const left = amount - moved;
  // A source left with units is still standing, so its storage minimum can be asked.
  const again =
    bendAgain &&
    moved > 0 &&
    left > 0 &&
    claimed !== null &&
    (claimed === 0 || claimed > moved) &&
    have > moved &&
    cappedByStorageMinimum(world, ctx, from, goodType, PICKUP_BEND_UNITS) > 0;
  if (!again) world.remove(settler, PickupClaim);
  else if (claimed !== null && claimed > 0) world.mut(settler, PickupClaim).amount = claimed - moved;
  return again ? left : 0;
}

/** The move of {@link pickupFromStore} without its claim; returns the units moved. */
function liftOffStore(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  from: Entity | null,
  goodType: number,
  amount: number,
  opened: boolean,
): number {
  const carried = carriedGoodForm(world, ctx, settler, goodType);
  if (from === null) {
    addCarry(world, settler, carried, amount);
    return amount;
  }
  const stock = accessibleStockAmounts(world, from);
  if (stock === undefined) return 0;
  const have = stock.get(goodType) ?? 0;
  const offered = opened ? have : have - openedUnitsAt(world, from, goodType);
  const moved = cappedByStorageMinimum(world, ctx, from, goodType, Math.min(amount, offered));
  if (moved <= 0) return 0;
  const degreeOfUse = moved === have ? openedDegreeAt(world, from, goodType) : ZERO;
  setAccessibleStockAmount(world, from, goodType, have - moved);
  recordGoodsShared(world, ownerOf(world, from), ownerOf(world, settler), goodType, moved);
  addCarry(world, settler, carried, moved, degreeOfUse);
  reapEmptyLoosePile(world, from);
  return moved;
}

/**
 * Deposit a settler's carried load. A {@link DeliveryFlag} is a marker, not a store: the load drops onto a
 * ground heap on the tile the settler stands on, pinned to that tile, so relocating the flag moves nothing
 * already dropped. Any other store takes the load into its own {@link Stockpile} up to the building type's
 * per-good capacity, overflow staying on the back, and so does an opened unit at a store that would use it up
 * as a whole one ({@link shelvesOpened}). Returns the units taken into a stockpile; a flag drop returns 0,
 * since a ground heap is not a delivery.
 */
export function pileupIntoStore(world: World, ctx: SystemContext, settler: Entity, store: Entity): number {
  if (world.has(store, DeliveryFlag)) {
    dropCarryAtOwnTile(world, ctx, settler);
    return 0;
  }
  const load = world.tryGet(settler, Carrying);
  if (load === undefined || load.amount <= 0) return 0;
  const qualityMoved = depositHomeQuality(world, ctx, store, load.goodType, load.amount);
  if (qualityMoved > 0) {
    recordGoodsShared(world, ownerOf(world, settler), ownerOf(world, store), load.goodType, qualityMoved);
    shrinkCarry(world, settler, load, qualityMoved);
    return qualityMoved;
  }
  if (isSoloSite(world, store) && !holdsSiteClaim(world, store, settler)) return 0;
  const stock = world.tryGet(store, Stockpile);
  if (stock === undefined) return 0;

  const slot = bankedSlot(world, ctx, store, load.goodType); // the shelf settles the good's final identity
  const have = stock.amounts.get(slot.goodType) ?? 0;
  const opened = load.degreeOfUse;
  const offered =
    opened === undefined || shelvesOpened(world, ctx, store, slot.goodType)
      ? load.amount
      : wholeUnitsIn(load);
  const moved = Math.min(offered, Math.max(0, slot.capacity - have));
  if (moved <= 0) return 0;
  if (opened !== undefined && moved === load.amount) {
    const openedBefore = openedUnitsAt(world, store, slot.goodType);
    addStockUnits(world, store, slot.goodType, { amount: moved, degreeOfUse: opened });
    // Two opened units that made one: the uses of a whole unit are gone.
    const joined =
      openedBefore > 0 && world.get(store, Stockpile).amounts.get(slot.goodType) !== have + moved;
    if (joined) recordGearDiscarded(world, ownerOf(world, store), slot.goodType);
    recordGoodsShared(world, ownerOf(world, settler), ownerOf(world, store), slot.goodType, moved);
    shrinkCarry(world, settler, load, moved);
    return moved;
  }

  let deposited = moved;
  // A stocked home with crockery adds a unit to each food delivery before it reaches the larder, made
  // by the home. Crockery spends one durability use per delivery batch, as in the original.
  const cooking = actionHomeQualityFor(ctx, 'cooking');
  if (
    isFood(ctx, slot.goodType) &&
    cooking !== undefined &&
    spendHomeQuality(world, store, 'cooking', cooking.useCost)
  )
    deposited += CROCKERY_BONUS_UNITS;
  const banked = Math.min(slot.capacity, have + deposited);
  setStockAmount(world, store, slot.goodType, banked);
  const made = banked - have - moved;
  recordGoods(world, ownerOf(world, store), 'goodsProduced', slot.goodType, made);
  recordFoodCooked(world, ownerOf(world, store), slot.goodType, made);
  recordBuildingOutput(world, store, ctx.tick, slot.goodType, made);
  recordGoodsShared(world, ownerOf(world, settler), ownerOf(world, store), slot.goodType, moved);
  shrinkCarry(world, settler, load, moved);
  return moved;
}
