import {
  type HaulingLift,
  liftsWithHaulingCart,
  Position,
  pullsHaulingCart,
  type SettlerIdentity,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { collectStandOf } from '../../footprint/index.js';
import { faceToward } from '../../movement/turning.js';
import { atomicDuration } from '../../readviews/animations.js';
import { accessibleStockAmounts, refillingGoodsOf } from '../../stores/index.js';
import {
  beginCartLift,
  carriesBetweenCartAndDoor,
  carryCapacityOf,
  cartStandNear,
  haulingCartLiftTicks,
} from '../../vehicles/hauling-cart.js';
import type { PlannerContext } from '../planner/context.js';
import { ANY_UNITS, interactionCell, unclaimedStockOf } from '../targets/index.js';
import { unreachableGoalVeto } from '../unreachable-goals.js';
import {
  atOrWalk,
  collectAtomicOf,
  PICKUP_ATOMIC_ID,
  PILEUP_ATOMIC_ID,
  startAtomic,
  startPickup,
} from './start.js';

// Moving goods between a store and the settler's hands or its hauling cart: the walk to the source, and the
// lifts at a cart standing by.

/** The ticks a hand-over at `at` takes a puller whose cart stands: the clip's own inside a house, the
 *  cart kind's lift beside a ground pile, where the unit moves between pile and hold in one go. */
function cartHandoverTicks(
  world: World,
  ctx: SystemContext,
  e: Entity,
  at: Entity,
  clipTicks: number,
): number {
  return carriesBetweenCartAndDoor(world, at)
    ? clipTicks
    : haulingCartLiftTicks(world, ctx.content, e, clipTicks);
}

/** How long a puller come to a house stands with the cart in hand before it lets go of it (named
 *  addition: without the beat the cart reads as dropped mid-stride). */
const CART_HALT_TICKS = TICKS_PER_SECOND / 3;

/** Halt at the cart's stand with the cart still in hand, then stand it down: for `lift`, or parked. */
export function startCartHalt(world: World, e: Entity, lift: HaulingLift | null): void {
  startAtomic(world, e, REFILL_WAIT_ATOMIC_ID, { kind: 'cartHalt', lift }, CART_HALT_TICKS, null);
}

/**
 * A carrier with its hauling cart lifts off the store or pile `from`, a handful a lift: the cart is stood
 * down here if still in hand, which at a house is all this does, after a halt ({@link startCartHalt}), the
 * carrier walking on to the door from its stand ({@link cartStandOrCell}); else one `haulLoad` plays. The
 * planner's hauling-cart rung plays the next while the lift continues ({@link cartLiftContinues}).
 */
export function startCartLoad(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  from: Entity,
  goodType: number,
  units: number,
  opened = false,
): void {
  const lift: HaulingLift = { kind: 'load', from, goodType, units, ...(opened ? { opened } : {}) };
  if (pullsHaulingCart(world, e) && carriesBetweenCartAndDoor(world, from)) {
    startCartHalt(world, e, lift);
    return;
  }
  beginCartLift(world, ctx, e, lift);
  const atomicId = collectAtomicOf(world, ctx, from);
  startAtomic(
    world,
    e,
    atomicId,
    { kind: 'haulLoad', from, goodType },
    cartHandoverTicks(world, ctx, e, from, atomicDuration(ctx.content, settler, atomicId)),
    from,
    atomicDuration(ctx.content, settler, atomicId),
  );
}

/** The unload twin of {@link startCartLoad}: one unit of `goodType`, as the hold books it, into `store`
 *  a lift, out of the carrier's hands at a house or the standing cart beside a pile. */
export function startCartUnload(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  store: Entity,
  goodType: number,
): void {
  const lift: HaulingLift = { kind: 'unload', store, goodType, refused: false };
  if (pullsHaulingCart(world, e) && carriesBetweenCartAndDoor(world, store)) {
    startCartHalt(world, e, lift);
    return;
  }
  beginCartLift(world, ctx, e, lift);
  startAtomic(
    world,
    e,
    PILEUP_ATOMIC_ID,
    { kind: 'haulUnload', store, goodType },
    cartHandoverTicks(world, ctx, e, store, atomicDuration(ctx.content, settler, PILEUP_ATOMIC_ID)),
    store,
    atomicDuration(ctx.content, settler, PILEUP_ATOMIC_ID),
  );
}

/** Turn the puller to its standing cart, which it lifts out of and sets into from the node beside it. */
function faceCart(world: World, e: Entity, vehicle: Entity): void {
  const from = world.tryGet(e, Position);
  const to = world.tryGet(vehicle, Position);
  if (from !== undefined && to !== undefined) faceToward(world, e, from, to);
}

/** Beside the standing cart: set what the hands hold into the hold, the lift lasting what the cart's
 *  kind sets ({@link haulingCartLiftTicks}). */
export function startCartStow(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  vehicle: Entity,
): void {
  faceCart(world, e, vehicle);
  startAtomic(
    world,
    e,
    PILEUP_ATOMIC_ID,
    { kind: 'cartStow', vehicle },
    haulingCartLiftTicks(world, ctx.content, e, atomicDuration(ctx.content, settler, PILEUP_ATOMIC_ID)),
    vehicle,
    atomicDuration(ctx.content, settler, PILEUP_ATOMIC_ID),
  );
}

/** The fetch twin of {@link startCartStow}: a handful of `goodType` out of the hold into the hands. */
export function startCartFetch(
  world: World,
  ctx: SystemContext,
  e: Entity,
  settler: SettlerIdentity,
  vehicle: Entity,
  goodType: number,
): void {
  faceCart(world, e, vehicle);
  startAtomic(
    world,
    e,
    PICKUP_ATOMIC_ID,
    { kind: 'cartFetch', vehicle, goodType },
    haulingCartLiftTicks(world, ctx.content, e, atomicDuration(ctx.content, settler, PICKUP_ATOMIC_ID)),
    vehicle,
    atomicDuration(ctx.content, settler, PICKUP_ATOMIC_ID),
  );
}

/** Walk to `from` and lift a carry-load of `goodType` (the settler's hands, or its hauling cart's free
 *  hold on top), at most `most` units, claiming the units still unclaimed there first so a settler planned
 *  after this one picks another source while it walks. An `opened` one comes for the part-used unit. */
export function walkPickupBatch(
  plan: PlannerContext,
  from: Entity,
  goodType: number,
  cell?: NodeId,
  most = Number.POSITIVE_INFINITY,
  opened = false,
): void {
  const { world, ctx, entity: e, supply } = plan;
  const capacity = Math.min(most, carryCapacityOf(world, ctx.content, e));
  const lent = unclaimedStockOf(world, ctx, supply, from, goodType, opened ? ANY_UNITS : undefined);
  const claimed = Math.min(capacity, lent);
  if (claimed > 0) supply.stampPickupClaim(e, { source: from, goodType, amount: claimed });
  walkThenLift(plan, from, goodType, capacity, undefined, cell, opened);
}

/**
 * A workshop input fetch of up to `amount` units: {@link walkPickupBatch}, except a walk to a self-filling
 * house of the good (`refills`, the source search's verdict) claims nothing there, since the original's
 * reservation never stops a second fetcher and a far walker must not hold the refill up. The zero claim
 * still names the source for the workplace's inbound count.
 */
export function walkFetchInput(
  plan: PlannerContext,
  from: Entity,
  goodType: number,
  refills: boolean,
  amount: number,
): void {
  const { world, ctx, entity: e, supply } = plan;
  const claimed = refills ? 0 : Math.min(amount, unclaimedStockOf(world, ctx, supply, from, goodType));
  if (claimed > 0 || refills) supply.stampPickupClaim(e, { source: from, goodType, amount: claimed });
  walkThenLift(plan, from, goodType, amount, refills);
}

/**
 * Where a settler bound for `at` walks: `cell`, the node it works `at` from, or, pulling a hauling cart to
 * a house, the cart's stand short of the door ({@link cartStandNear}), where it lets go of the cart and
 * walks the rest on foot.
 */
export function cartStandOrCell(plan: PlannerContext, at: Entity, cell: NodeId): NodeId {
  const { world, ctx, terrain, entity: e, here } = plan;
  if (!pullsHaulingCart(world, e) || !carriesBetweenCartAndDoor(world, at)) return cell;
  return cartStandNear(world, ctx, terrain, cell, here, unreachableGoalVeto(world, ctx, e)) ?? cell;
}

/** The first short idle slot (`setatomic <job> 2`), played by a fetcher waiting at an empty well or hive. */
const REFILL_WAIT_ATOMIC_ID = 2;

/**
 * Walk to `from`, at the stand its own collect action plays from or else its door, then start the pickup.
 * Original behavior: at a self-filling house of the good the clip starts while the shelf holds a unit,
 * whatever is claimed, so parallel lifters may start; the first clip to finish takes it and the rest end
 * empty-handed. On an empty shelf the original idles a clip and searches
 * again; here the settler idles, keeping its errand, until the tick after the next refill beat.
 * `refills` is the caller's verdict on `from`, else judged on arrival at an empty shelf.
 */
function walkThenLift(
  plan: PlannerContext,
  from: Entity,
  goodType: number,
  amount: number,
  refills?: boolean,
  cell?: NodeId,
  opened = false,
): void {
  const { world, ctx, terrain, entity: e, here } = plan;
  const door =
    cell ?? collectStandOf(world, ctx, terrain, from) ?? interactionCell(world, ctx, terrain, from, here);
  atOrWalk(world, e, here, cartStandOrCell(plan, from, door), () => {
    const empty = (accessibleStockAmounts(world, from)?.get(goodType) ?? 0) <= 0;
    if (empty && (refills ?? refillingGoodsOf(world, ctx, from).includes(goodType))) {
      startRefillWait(world, ctx, e);
    } else if (liftsWithHaulingCart(world, e)) {
      startCartLoad(world, ctx, e, plan.identity, from, goodType, amount, opened);
    } else {
      startPickup(world, ctx, e, plan.identity, from, goodType, amount, opened);
    }
  });
}

/** Idle at an empty well or hive until the tick after its next refill beat, keeping the errand. */
export function startRefillWait(world: World, ctx: SystemContext, e: Entity): void {
  startAtomic(world, e, REFILL_WAIT_ATOMIC_ID, { kind: 'idle' }, ticksPastNextRefill(ctx.tick), null);
}

/** The wait's length from `tick`, counted: it ends on the next refill beat, `tick` included, and the refill
 *  runs after the planner on its beat, so the waiter plans again on the tick after and finds the unit. */
function ticksPastNextRefill(tick: number): number {
  return ((TICKS_PER_SECOND - (tick % TICKS_PER_SECOND)) % TICKS_PER_SECOND) + 1;
}
