import {
  DeliveryFlag,
  JobAssignment,
  pullsHaulingCart,
  SiteAssignment,
  Stockpile,
  sameSideAs,
  TrainingOrder,
  UnderConstruction,
} from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { buildingBlockedCells } from '../../../footprint/index.js';
import { buildMaterialUnits, handsUnits } from '../../../readviews/tribes/carry.js';
import { bankedSlot, neededConstructionGoods } from '../../../stores/index.js';
import { type PlannerContext, planRank } from '../../planner/context.js';
import { type Qualified, unclaimedStockOf } from '../../targets/index.js';
import { unreachableGoalVeto } from '../../unreachable-goals.js';
import { carriedGoodForm } from './delivery-targets.js';
import { towerShyOwner, workAreaGate } from './haul-flag-area.js';
import { looseHeapGood, roomLeftForPorters } from './haul-targets.js';

/**
 * How far from where it stands a settler with a hand still free walks to a ground heap for more of the
 * good it carries, in half-cell nodes (Manhattan, as a work area spans): a step or two aside, half the
 * sweep of a cart's round. Named approximation of the owner's rule that the second unit lies close
 * enough to pay for the detour.
 */
export const PAIR_TOP_UP_REACH = 6;

/** A heap to lift more of a carried good from: the heap, the good it holds and the units to take. */
export interface PairTopUp {
  readonly from: Entity;
  readonly goodType: number;
  readonly amount: number;
}

/**
 * Where a settler carrying `load` to `sink` tops it up first, or null: its hands take more of the good
 * ({@link handsUnits}, or {@link buildMaterialUnits} for a site it works on), the sink takes more than the
 * load, and the nearest loose heap of the good within {@link PAIR_TOP_UP_REACH} of where it stands, not
 * the sink itself, has whole units no one else has claimed. A cart puller fills its cart instead. Our rule: a
 * second unit comes from close by or not at all.
 */
export function pairTopUp(
  plan: PlannerContext,
  load: { readonly goodType: number; readonly amount: number },
  sink: Entity,
): PairTopUp | null {
  const { world, ctx, terrain, entity: e, here, targets, supply } = plan;
  const site = world.has(sink, UnderConstruction);
  const hands =
    site && worksOnSite(world, e, sink)
      ? buildMaterialUnits(ctx.content, plan.tribe, plan.jobType)
      : handsUnits(ctx.content, plan.tribe, plan.jobType);
  if (hands <= load.amount || pullsHaulingCart(world, e)) return null;
  const want = Math.min(hands, sinkTakes(plan, sink, load.goodType, site)) - load.amount;
  if (want <= 0) return null;
  const walls = buildingBlockedCells(world, ctx, terrain);
  const shy = towerShyOwner(plan);
  const heapOf = (pile: Entity): Qualified<number> | null =>
    pile === sink
      ? null
      : looseHeapGood(
          plan,
          walls,
          shy,
          pile,
          (g, opened) => !opened && carriedGoodForm(world, ctx, e, g) === load.goodType,
        );
  const found = targets.stockpileCells.nearestLoose(
    here,
    planRank(plan),
    heapOf,
    workAreaGate(terrain, here, PAIR_TOP_UP_REACH, plan.limit),
    unreachableGoalVeto(world, ctx, e),
    sameSideAs(world, plan.owner),
  );
  if (found === null) return null;
  const amount = Math.min(want, unclaimedStockOf(world, ctx, supply, found.entity, found.payload));
  return amount > 0 ? { from: found.entity, goodType: found.payload, amount } : null;
}

/** Whether `settler` builds, crews or trains at `site`; a craftsman whose own output finds the site on its
 *  way works its trade, and carries what its hands take there (owner ruling). */
function worksOnSite(world: World, settler: Entity, site: Entity): boolean {
  return (
    world.tryGet(settler, SiteAssignment)?.site === site ||
    world.tryGet(settler, TrainingOrder)?.house === site ||
    world.tryGet(settler, JobAssignment)?.workplace === site
  );
}

/**
 * The units of `goodType` `sink` takes in all, the load in hand included: a site's still-needed bill past
 * the other settlers' loads on their way, the settler's own store's room past its fellow porters' loads,
 * any other shelf's room past the runs bound for it; nothing for a flag's yard or a sink with no shelf.
 */
function sinkTakes(plan: PlannerContext, sink: Entity, goodType: number, site: boolean): number {
  const { world, ctx, entity: e, supply } = plan;
  if (site) {
    return (
      neededConstructionGoods(world, ctx, sink, supply).find((need) => need.goodType === goodType)?.amount ??
      0
    );
  }
  const stock = world.tryGet(sink, Stockpile);
  if (stock === undefined || world.has(sink, DeliveryFlag)) return 0;
  if (world.tryGet(e, JobAssignment)?.workplace === sink) return roomLeftForPorters(plan, sink, goodType);
  const slot = bankedSlot(world, ctx, sink, goodType);
  return slot.capacity - (stock.amounts.get(slot.goodType) ?? 0) - supply.inboundOf(sink, goodType);
}
