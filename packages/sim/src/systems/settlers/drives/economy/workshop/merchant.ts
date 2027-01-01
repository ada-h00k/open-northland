import { hexDistanceBetween } from '@open-northland/data';
import { Chat, Owner, TALK_ATOMIC_ID, waitsForCustomer } from '../../../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../../../core/loop.js';
import type { Entity } from '../../../../../ecs/world.js';
import {
  agreeOnDeal,
  DEALS_A_VISIT,
  fullPurchaseShelves,
  isNextAtDeals,
  marketWorkOf,
} from '../../../../market/index.js';
import {
  awaitNextCustomer,
  byHouse,
  callCustomer,
  endChat,
  stallSpot,
  type VisitPurpose,
} from '../../../../social/index.js';
import { assignedWorkers } from '../../../../stores/assigned-workers.js';
import { marketOf, mergedRecipeOf } from '../../../../stores/index.js';
import { walkPickupBatch } from '../../../atomics/lift.js';
import { atOrWalk, standsAt, startAtomic } from '../../../atomics/start.js';
import { enterBuilding } from '../../../enter-building.js';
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
 * MERCHANT - an operator of a market. He strolls along his house's stalls, people of the neighbourhood walk up
 * to him one at a time, and each short talk agrees on a deal. The one nearest to the door goes inside for them, a few
 * at a time or sooner with nobody to talk to, and works a moment over each while the others talk on. With nothing left
 * to sell on the shelves he sees to them first, as any craftsman does: he clears a full one or fetches a good on
 * sale the house is out of. With nothing to fetch either he gossips on, for the little trade value a talk earns,
 * until the house holds all it may. Only after a long wait does he agree on a deal without a talk, so a market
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
  const { talk, agreed, overdue } = marketWorkOf(world, ctx, house);
  // Idle chatter gives way to trade, as it does to any work.
  if ((talk !== 'nothing' || agreed > 0) && world.has(e, Chat)) endChat(world, ctx.tick, e);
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
  const isNext = agreed > 0 && isNextAtDeals(world, terrain, house, e, door, overdue);
  const isWorthTheWay = agreed >= DEALS_A_VISIT || standsAt(world, e, here, door);
  if (!(isNext && isWorthTheWay) && talk === 'deal' && customerComes('trade')) return;
  if (isNext) {
    enterBuilding(world, e, house, here, door, () => workOverDeal(plan, house));
    return;
  }
  if (talk === 'deal') {
    if (mayTrade && away > AT_STALLS_NODES) {
      stroll();
      return;
    }
    if (!waitsForCustomer(world, ctx.tick, e)) {
      agreeOnDeal(world, house);
      awaitNextCustomer(world, ctx.tick, e);
      stroll();
      return;
    }
  }
  if (tendShelves(plan, house, seatClaims)) return;
  if (talk !== 'deal' && customerComes(talk === 'gossip' ? 'trade' : 'company')) return;
  if (haulWorkplaceOutput(plan, house)) return;
  // A chat he keeps the neighbours company with goes on.
  if (!world.has(e, Chat)) stroll();
}

/** The moment inside a deal costs a merchant: the clip is his talk, which nobody sees. */
function workOverDeal({ world, ctx, entity: e }: PlannerContext, house: Entity): void {
  const seconds = marketOf(world, ctx, house)?.dealSeconds ?? 0;
  const ticks = seconds * TICKS_PER_SECOND;
  startAtomic(world, e, TALK_ATOMIC_ID, { kind: 'marketDeal', house }, ticks, house);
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
