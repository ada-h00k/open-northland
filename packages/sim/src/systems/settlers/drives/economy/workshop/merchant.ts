import { Chat, Owner, TALK_ATOMIC_ID } from '../../../../../components/index.js';
import type { Entity } from '../../../../../ecs/world.js';
import { fullPurchaseShelves, marketHasDeal } from '../../../../market/index.js';
import { atomicDuration } from '../../../../readviews/animations.js';
import { endChat, planAccost } from '../../../../social/index.js';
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
 * MERCHANT - an operator of a market. His deals are his talk: he stops someone near the house for a round
 * of conversation, or with nobody willing talks one over by the stalls, and the deal is struck as the
 * round ends. With no deal open he still keeps passers-by company, then sees to the shelves as any
 * craftsman does: he clears a full one, fetches a good on sale the house is out of, or carries out what it
 * bought. Otherwise he loiters by the door. Owner's design: a lively market whose neighbours never lack
 * company.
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
  // Idle chatter gives way to a customer or a deal, as it does to any work.
  if (deal && world.has(e, Chat)) endChat(world, ctx.tick, e);
  if (!world.has(e, Chat)) {
    const { x, y } = terrain.coordsOf(door);
    const colleagues = assignedWorkers(world, house);
    if (planAccost(world, ctx, e, x, y, plan.gossipCandidates, colleagues, deal)) return;
  }
  if (deal) {
    const stand = loiterCell(world, terrain, e, here, door, spacing);
    atOrWalk(world, e, here, stand, () => {
      const ticks = atomicDuration(ctx.content, plan.identity, TALK_ATOMIC_ID);
      startAtomic(world, e, TALK_ATOMIC_ID, { kind: 'marketDeal', house }, ticks, house);
    });
    return;
  }
  const blocked = oneToHaul(plan, fullPurchaseShelves(world, ctx, house));
  if (blocked !== null) {
    walkPickupBatch(plan, house, blocked);
    return;
  }
  const orders = mergedRecipeOf(world, ctx, house);
  if (orders !== undefined) {
    const source = nearestMissingInputSource(plan, house, marketSupply(world, ctx, house, orders), {
      restockToCapacity: false,
      inbound: (good) => seatClaims.inboundOf(plan, house, good),
    });
    if (source !== null) {
      routeToInputSource(plan, house, source, seatClaims);
      return;
    }
  }
  if (haulWorkplaceOutput(plan, house)) return;
  loiterByDoor(plan, house, spacing, false, idle);
}
