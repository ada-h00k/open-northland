import { JobAssignment, Stockpile, UnderConstruction } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { jobCanHarvestGood } from '../../../economy/work-flag.js';
import { groundOutsideZone } from '../../../forbidden-zone/index.js';
import { graceSupplyWanted, templeFuelShortfall } from '../../../lifecycle/temple/index.js';
import { exportedGoodForm, isTempleFuel, isTempleSupply, personJobOf } from '../../../readviews/index.js';
import { bankedSlot } from '../../../stores/index.js';
import type { PlannerContext } from '../../planner/context.js';
import { interactionCell } from '../../targets/index.js';
import { siteBehindZone, zoneKeepsFrom } from '../cut-off.js';
import {
  DELIVERY_RULES,
  type DeliverySearchArea,
  type DeliveryVerdict,
  deliverySearchArea,
} from './delivery-rules.js';

/** The store a settler carrying `goodType` should deliver it to, or null when no rule can place the load;
 *  `opened` for a load that is one part-used unit ({@link isOpenedLoad}). */
export function deliveryTargetFor(plan: PlannerContext, goodType: number, opened = false): Entity | null {
  // Resolved on the first searched rule, so a load a bound rule claims costs no confinement lookup.
  let area: DeliverySearchArea | null = null;
  for (const rule of DELIVERY_RULES) {
    if (opened && rule.usesUp === true) continue;
    let verdict: DeliveryVerdict;
    if (rule.kind === 'bound') {
      verdict = rule.resolve(plan, goodType, opened);
      // A bound store behind his player's forbidden zone takes no load, so the next rule may place it.
      if (verdict !== null && verdict !== 'no-sink' && storeBehindZone(plan, verdict)) verdict = null;
    } else {
      area ??= deliverySearchArea(plan);
      verdict = rule.resolve(plan, goodType, area, opened);
    }
    if (verdict === 'no-sink') return null;
    if (verdict !== null) return verdict;
  }
  return null;
}

/**
 * Where this settler's `good` would be delivered right now, or null: the same decision the delivery rung
 * makes once the good is on its back. Probes the carried form, memoized per planner call.
 */
export function deliverySinkProbe(
  plan: PlannerContext,
): (goodType: number, opened?: boolean) => Entity | null {
  const whole = new Map<number, Entity | null>();
  const part = new Map<number, Entity | null>();
  return (rawGoodType: number, opened = false): Entity | null => {
    const memo = opened ? part : whole;
    const goodType = carriedGoodForm(plan.world, plan.ctx, plan.entity, rawGoodType);
    // Tick-global precondition: when no store anywhere could take the good, skip the routing walk. It
    // deliberately ignores construction-site sinks, which builders supply through their own fetch rung.
    if (!plan.targets.sinks.has(goodType)) return null;
    let known = memo.get(goodType);
    if (known === undefined) {
      known = deliveryTargetFor(plan, goodType, opened);
      memo.set(goodType, known);
    }
    return known;
  };
}

/**
 * The units of `goodType` the store this carrier would deliver it to still has room for, so a cart lifts
 * no more of a good than lands, yet always the unit the routing admitted; unbounded for a sink that is
 * no shelf, a site or a flag's yard. Zero with no sink.
 */
export function sinkRoomFor(plan: PlannerContext, goodType: number): number {
  const { world, ctx, entity: e } = plan;
  const carried = carriedGoodForm(world, ctx, e, goodType);
  const sink = deliveryTargetFor(plan, carried);
  if (sink === null) return 0;
  if (world.has(sink, UnderConstruction) || !world.has(sink, Stockpile)) return Number.POSITIVE_INFINITY;
  const slot = bankedSlot(world, ctx, sink, carried);
  const room = slot.capacity - (world.get(sink, Stockpile).amounts.get(slot.goodType) ?? 0);
  return Math.max(1, Math.min(room, templeRoomFor(plan, sink, slot.goodType)));
}

/** The units of a temple's fuel, or of what its priests burn for grace, `store` still takes once every load on its
 *  way lands, the priests' included; unbounded for any other good or store. */
export function templeRoomFor(plan: PlannerContext, store: Entity, goodType: number): number {
  const { world, ctx, supply } = plan;
  if (isTempleFuel(world, ctx, store, goodType)) return templeFuelShortfall(world, ctx, supply, store);
  if (!isTempleSupply(world, ctx, store, goodType)) return Number.POSITIVE_INFINITY;
  return graceSupplyWanted(world, ctx, supply, store)?.units ?? 0;
}

/** Whether this settler's `good` would be delivered into its own workplace right now: what a store's
 *  porter, which works for its store alone (owner ruling), may lift. A temple's lifts only what its priests
 *  still need, since nobody takes it back out. */
export function homeBoundGoodProbe(plan: PlannerContext): GoodTest {
  const sink = deliverySinkProbe(plan);
  const home = plan.world.tryGet(plan.entity, JobAssignment)?.workplace;
  return (goodType, opened) =>
    home !== undefined && sink(goodType, opened) === home && templeRoomFor(plan, home, goodType) > 0;
}

/** Whether this settler's `good` could be delivered anywhere right now, so a pickup rung cannot lift a
 *  load that would be shed at its feet and re-lifted next tick. */
export function deliverableGoodProbe(plan: PlannerContext): (goodType: number) => boolean {
  const sink = deliverySinkProbe(plan);
  return (goodType) => sink(goodType) !== null;
}

/** Whether a source's good is one the asker takes; `opened` when all the source has left of it is a
 *  part-used unit. */
export type GoodTest = (goodType: number, opened?: boolean) => boolean;

/**
 * The form `goodType` takes on a settler's back when lifted: a dish becomes its edible unless the lifter's
 * own trade harvests it raw, so a hunter lifts meat as meat while anyone else lifting the same unit holds
 * food. Source basis: observation of the original.
 */
export function carriedGoodForm(world: World, ctx: SystemContext, settler: Entity, goodType: number): number {
  const jobType = personJobOf(world, ctx.content, settler);
  if (jobType !== null && jobCanHarvestGood(ctx, jobType, goodType)) {
    return goodType;
  }
  return exportedGoodForm(ctx, goodType);
}

function storeBehindZone(plan: PlannerContext, store: Entity): boolean {
  const { world, ctx, terrain, entity, here } = plan;
  if (groundOutsideZone(world, ctx.content, terrain, entity, here) === null) return false;
  if (world.has(store, UnderConstruction)) return siteBehindZone(world, ctx, terrain, entity, store);
  return zoneKeepsFrom(world, ctx, terrain, entity, interactionCell(world, ctx, terrain, store, here));
}
