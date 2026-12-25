import { Chat, Owner, TALK_ATOMIC_ID, waitsForCustomer } from '../../../../../components/index.js';
import type { Entity } from '../../../../../ecs/world.js';
import { fullPurchaseShelves, marketHasDeal } from '../../../../market/index.js';
import { atomicDuration } from '../../../../readviews/animations.js';
import { awaitNextCustomer, endChat, planAccost } from '../../../../social/index.js';
import { assignedWorkers } from '../../../../stores/assigned-workers.js';
import { mergedRecipeOf } from '../../../../stores/index.js';
import { walkPickupBatch } from '../../../atomics/lift.js';
import { atOrWalk, startAtomic } from '../../../atomics/start.js';
import type { PlannerContext } from '../../../planner/context.js';
import type { IdleStands } from '../../../planner/idle-replan.js';
import type { PlannerSpacing } from '../../../planner/spacing.js';
import { interactionCell } from '../../../targets/index.js';
import { loiterCell } from '../../spacing.js';
import {
  haulWorkplaceOutput,
  loiterByDoor,
  marketSupply,
  oneToHaul,
  routeToInputSource,
  type WorkSeatClaims,
} from './index.js';
import { nearestMissingInputSource } from './supply.js';

/**
 * MERCHANT - an operator of a market, whose work is talk: he goes from one neighbour to the next, and each
 * short talk strikes a deal at its end. Between customers he sees to the shelves as any craftsman does: he
 * clears a full one, fetches a good on sale the house is out of or carries out what it bought, and else
 * stands by the stalls. Only after a long wait does he talk a deal over alone, so a market nobody passes
 * still trades, but slowly. With no deal open he keeps the neighbours company. Owner's design: a lively
 * market whose neighbours never lack company and are never held for long.
 */
export function planMerchant(
  plan: PlannerContext,
  house: Entity,
  seatClaims: WorkSeatClaims,
  spacing: PlannerSpacing,
  idle: IdleStands,
): void {
  const { world, ctx, terrain, entity: e, here } = plan;
  const door = interactionCell(world, ctx, terrain, house, here);
  if (!world.has(e, Owner)) {
    loiterByDoor(plan, house, spacing, false, idle);
    return;
  }
  const deal = marketHasDeal(world, ctx, house);
  // Idle chatter gives way to a deal, as it does to any work.
  if (deal && world.has(e, Chat)) endChat(world, ctx.tick, e);
  const accosts = (): boolean => {
    if (world.has(e, Chat)) return false;
    const { x, y } = terrain.coordsOf(here);
    const colleagues = assignedWorkers(world, house);
    return planAccost(world, ctx, e, x, y, terrain.coordsOf(door), plan.gossipCandidates, colleagues);
  };
  const standByStalls = (atStand: () => void): void =>
    atOrWalk(world, e, here, loiterCell(world, terrain, e, here, door, spacing), atStand);
  if (deal) {
    if (accosts()) return;
    if (!waitsForCustomer(world, ctx.tick, e)) {
      standByStalls(() => {
        const ticks = atomicDuration(ctx.content, plan.identity, TALK_ATOMIC_ID);
        startAtomic(world, e, TALK_ATOMIC_ID, { kind: 'marketDeal', house }, ticks, house);
        awaitNextCustomer(world, ctx.tick, e);
      });
      return;
    }
  }
  if (tendShelves(plan, house, seatClaims)) return;
  if (!deal && accosts()) return;
  if (haulWorkplaceOutput(plan, house)) return;
  if (deal) standByStalls(() => {});
  else loiterByDoor(plan, house, spacing, false, idle);
}

/** Clear a full shelf of what the house buys, or fetch a good on sale it is out of. */
function tendShelves(plan: PlannerContext, house: Entity, seatClaims: WorkSeatClaims): boolean {
  const { world, ctx } = plan;
  const blocked = oneToHaul(plan, fullPurchaseShelves(world, ctx, house));
  if (blocked !== null) {
    walkPickupBatch(plan, house, blocked);
    return true;
  }
  const orders = mergedRecipeOf(world, ctx, house);
  if (orders === undefined) return false;
  const source = nearestMissingInputSource(plan, house, marketSupply(world, ctx, house, orders), {
    restockToCapacity: false,
    inbound: (good) => seatClaims.inboundOf(plan, house, good),
  });
  if (source === null) return false;
  routeToInputSource(plan, house, source, seatClaims);
  return true;
}
