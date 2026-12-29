import { hexDistanceBetween } from '@open-northland/data';
import { Chat, Owner, TALK_ATOMIC_ID, waitsForCustomer } from '../../../../../components/index.js';
import type { Entity } from '../../../../../ecs/world.js';
import { fullPurchaseShelves, openMarketTalk } from '../../../../market/index.js';
import { atomicDuration } from '../../../../readviews/animations.js';
import {
  awaitNextCustomer,
  byHouse,
  callCustomer,
  endChat,
  stallSpot,
  type VisitPurpose,
} from '../../../../social/index.js';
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

/** How far in half-cell nodes from his spot at the stalls a merchant on his way back from an errand has the next
 *  customer come already, and within which he counts as there. Authored values, 15 and three cells. */
const CALL_BACK_NODES = 30;
const AT_STALLS_NODES = 6;

/**
 * MERCHANT - an operator of a market, whose work is talk: he strolls along his house's stalls, people of the
 * neighbourhood walk up to him one at a time, and each short talk strikes a deal at its end. With nothing left
 * to sell on the shelves he sees to them first, as any craftsman does: he clears a full one or fetches a good on
 * sale the house is out of. With nothing to fetch either he gossips on, for the little trade value a talk earns,
 * while the house saves for a purchase. Only after a long wait does he talk a deal over alone, so a market
 * nobody passes still trades, but slowly. With nothing to earn he keeps the neighbours company and calls nobody
 * off his work. Owner's design: life goes on all along the stalls, and it holds nobody long.
 */
export function planMerchant(
  plan: PlannerContext,
  house: Entity,
  seatClaims: WorkSeatClaims,
  spacing: PlannerSpacing,
  idle: IdleStands,
): void {
  const { world, ctx, terrain, entity: e, here } = plan;
  if (!world.has(e, Owner)) {
    loiterByDoor(plan, house, spacing, false, idle);
    return;
  }
  const talk = openMarketTalk(world, ctx, house);
  // Idle chatter gives way to trade, as it does to any work.
  if (talk !== 'nothing' && world.has(e, Chat)) endChat(world, ctx.tick, e);
  const door = interactionCell(world, ctx, terrain, house, here);
  // With no spot free along the stalls he waits by the door, as any craftsman.
  const free = stallSpot(world, ctx, terrain, house, e, spacing.occupancy);
  const spot = free ?? loiterCell(world, terrain, e, here, door, spacing);
  const stall = terrain.coordsOf(spot);
  const at = terrain.coordsOf(here);
  const away = hexDistanceBetween(at.x, at.y, stall.x, stall.y);
  // One who found no spot free by the house trades nowhere else.
  const mayTrade = byHouse(terrain, spot, door);
  const customerComes = (purpose: VisitPurpose): boolean =>
    !world.has(e, Chat) &&
    mayTrade &&
    away <= CALL_BACK_NODES &&
    callCustomer(
      world,
      ctx,
      terrain,
      e,
      stall.x,
      stall.y,
      terrain.coordsOf(door),
      plan.gossipCandidates,
      assignedWorkers(world, house),
      purpose,
    );
  // On the short beat, so he looks round for the next customer every other second.
  const stroll = (): void => atOrWalk(world, e, here, spot, () => idle.stand(e, false, true));
  if (talk === 'deal') {
    if (customerComes('trade')) return;
    if (mayTrade && away > AT_STALLS_NODES) {
      stroll();
      return;
    }
    if (mayTrade && !waitsForCustomer(world, ctx.tick, e)) {
      const ticks = atomicDuration(ctx.content, plan.identity, TALK_ATOMIC_ID);
      startAtomic(world, e, TALK_ATOMIC_ID, { kind: 'marketDeal', house }, ticks, house);
      awaitNextCustomer(world, ctx.tick, e);
      return;
    }
  }
  if (tendShelves(plan, house, seatClaims)) return;
  if (talk !== 'deal' && customerComes(talk === 'gossip' ? 'trade' : 'company')) return;
  if (haulWorkplaceOutput(plan, house)) return;
  // A chat he keeps the neighbours company with goes on.
  if (!world.has(e, Chat)) stroll();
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
