import type { Recipe } from '@open-northland/data';
import { Building, Stockpile, sameSideAs, usableStoreFor } from '../../../../../components/index.js';
import { ONE } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import type { NodeId } from '../../../../../nav/terrain/index.js';
import { pileUnderEnemyTowers } from '../../../../conflict/tower-reach.js';
import type { SystemContext } from '../../../../context.js';
import { craftablePoolInto } from '../../../../economy/production/craftable-pool.js';
import { startableCycleCount } from '../../../../economy/production.js';
import { religionAllowsAtomic } from '../../../../lifecycle/needs/religion.js';
import { houseNationOf, settlerIdentity, vehicleHouseOfGood } from '../../../../readviews/index.js';
import { productionAtomic } from '../../../../readviews/production-atomic.js';
import {
  buildingProduces,
  isWorkplaceOutput,
  marketOf,
  mergedRecipeOf,
  nationBillsOf,
  recipeConsumes,
  recipesByProductOf,
  type SupplyTally,
  stockCapacity,
} from '../../../../stores/index.js';
import { type PlannerContext, planRank } from '../../../planner/context.js';
import {
  FetchableStock,
  type InteractionCellIndex,
  interactionCell,
  QUALIFIES,
  unclaimedStockOf,
} from '../../../targets/index.js';
import { unreachableGoalVeto } from '../../../unreachable-goals.js';
import { type HaulFlagArea, towerShyOwner } from '../haul-flag-area.js';

// The producer supply scans: a worker fetches the recipe inputs its workplace is short on and hauls the
// finished output out, so the loop closes without a dedicated carrier. Every choice is recipe-driven and
// canonically scanned, so the winner never depends on store history.

/**
 * The recipes an operator's rotation would actually pick at `workplace`: its craftable products resolved
 * back to their per-product recipes, empty when it has earned none of them.
 */
export function operatorRecipes(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  operator: Entity,
): readonly Recipe[] {
  const recipes = recipesByProductOf(world, ctx, workplace);
  if (recipes === undefined) return [];
  const own: Recipe[] = [];
  const pool = poolScratch;
  const size = craftablePoolInto(world, ctx, operator, recipes, pool);
  for (let i = 0; i < size; i++) {
    const good = pool[i] as number;
    const recipe = recipes.get(good);
    if (
      recipe !== undefined &&
      religionAllowsAtomic(
        world,
        ctx,
        operator,
        productionAtomic(ctx.content, settlerIdentity(world, ctx.content, operator), good),
      )
    )
      own.push(recipe);
  }
  return own;
}

/** The craftable pool {@link operatorRecipes} walks, rewritten per call. */
const poolScratch: number[] = [];

/** Additional batches this operator could start. Existing batches are claimed individually by the
 * planner, so suspended work cannot take a seat from a free recipe. The max across products is an
 * approximation: input reservations and actual starts remain owned by the production system. */
export function workSeatCount(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  own: readonly Recipe[],
): number {
  const b = world.tryGet(workplace, Building);
  if (b === undefined || b.built < ONE) return 0; // a construction site never starts a cycle
  let startable = 0;
  for (const recipe of own) {
    startable = Math.max(startable, startableCycleCount(world, ctx, workplace, recipe));
  }
  return startable;
}

/**
 * What a carrier brings `workplace` for `recipe`, one of its crew's: its inputs, or for a vehicle, whose recipe
 * lists none, the goods in its yard house's bill that `whole`, the shop's merged recipe, takes. A bill's other
 * good, as a ship's leather, is left to the vehicle's builder to fetch.
 */
export function suppliedInputs(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  whole: Recipe,
  recipe: Recipe,
): Recipe['inputs'] {
  const product = recipe.outputs[0]?.goodType;
  const yard = product === undefined ? undefined : vehicleHouseOfGood(ctx.content, product);
  if (yard === undefined) return recipe.inputs;
  const nation = houseNationOf(ctx.content, world.get(workplace, Building));
  const bill = nationBillsOf(world, ctx.content, nation).get(yard) ?? [];
  return bill.filter(({ goodType }) => recipeConsumes(whole.inputs, goodType));
}

/** The store a producer worker fetches one unit of a missing recipe input from. */
export interface MissingInputSource {
  readonly store: Entity;
  readonly goodType: number;
  /** The units the input is short of its target, what is already on its way counted. */
  readonly shortfall: number;
}

/**
 * How far a fetch tops an input up. `restockToCapacity` raises the target from the recipe amount to the
 * workplace's declared input-slot capacity, the bound carrier's shape (observed original behaviour).
 * `inbound`, when given, counts the units other settlers are bringing as already stocked.
 */
export interface InputShortfall {
  readonly restockToCapacity: boolean;
  readonly inbound?: (goodType: number) => number;
}

/**
 * The source for the input `workplace` lacks most, or null when every input is stocked and nothing
 * reachable holds a short one: the store nearest the workplace's door that holds the good. Short inputs
 * rank by how full they are against their target, emptiest first, ties in recipe order; an input no
 * reachable store holds falls through to the next. The trip brings one unit, so a shortfall of two is two
 * trips. Never from another player's store he did not open to the seeker, which a market takes nothing from,
 * nor a cell the worker failed to reach, nor a source whose units of the good are all claimed by settlers
 * already walking to it, nor a pile under an enemy tower.
 *
 * Original behavior: the source search starts from the work centre, here the door, not the worker. A
 * self-filling house of the good qualifies whoever else walks to it, so a fetcher always uses the nearest
 * well or hive (owner ruling).
 *
 * Approximation: the original's pick order between short inputs is unobserved; emptiest-first is authored.
 */
export function nearestMissingInputSource(
  plan: PlannerContext,
  workplace: Entity,
  recipe: Recipe,
  shortfall: InputShortfall,
  /** Look only at the stores and ground piles in a flagged carrier's pickup area, ranked from its flag. */
  area?: HaulFlagArea,
  /** Goods an earlier search of this same visit found no source for, with nothing written since; each
   *  good this search finds none for is added. */
  unsourced?: number[],
): MissingInputSource | null {
  const { world, ctx, here, targets } = plan;
  const stock = world.get(workplace, Stockpile).amounts;
  const avoid = unreachableGoalVeto(world, ctx, plan.entity);
  // An ally lends his stores to be used up, not to be sold for the borrower's trade value.
  const onSide =
    marketOf(world, ctx, workplace) === undefined
      ? usableStoreFor(world, plan.owner)
      : sameSideAs(world, plan.owner);
  const inputs = recipe.inputs;
  // Each round picks the emptiest short input ranked after the previous round's pick, so a fall-through
  // walks the ranking without building it; the rescan only repeats when a pick has no source.
  let lastIndex = -1;
  let lastHave = 0;
  let lastTarget = 0;
  for (;;) {
    let pick = -1;
    let pickHave = 0;
    let pickTarget = 0;
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input === undefined) continue;
      const have = (stock.get(input.goodType) ?? 0) + (shortfall.inbound?.(input.goodType) ?? 0);
      const target = shortfall.restockToCapacity
        ? stockCapacity(world, ctx, workplace, input.goodType)
        : input.amount;
      if (have >= target) continue;
      if (lastIndex >= 0 && !ranksBefore(lastHave, lastTarget, lastIndex, have, target, i)) continue;
      if (pick < 0 || ranksBefore(have, target, i, pickHave, pickTarget, pick)) {
        pick = i;
        pickHave = have;
        pickTarget = target;
      }
    }
    const input = inputs[pick];
    if (input === undefined) return null;
    const goodType = input.goodType;
    const holding =
      unsourced?.includes(goodType) === true || sideLendsNone(plan, goodType)
        ? null
        : targets.bands.holding(goodType);
    // An empty band finds nothing whatever the gate, so its goods limit is never asked.
    const band = holding?.hasCandidates() === true ? holding : null;
    // Only the search inside the flag's area takes a pile under fire on the player's flag.
    const shy = area === undefined ? plan.owner : towerShyOwner(plan);
    // The workplace never supplies itself.
    const source = (e: Entity): typeof QUALIFIES | null =>
      e !== workplace &&
      unclaimedStockOf(world, ctx, plan.supply, e, goodType) > 0 &&
      !pileUnderEnemyTowers(world, ctx, shy, e)
        ? QUALIFIES
        : null;
    const winner =
      band === null
        ? null
        : area !== undefined
          ? band.nearest(
              here,
              planRank(plan, area.center),
              source,
              targets.bands.goodsGate(here, plan.owner, area.gate),
              avoid,
              onSide,
            )
          : nearestFromDoor(plan, workplace, band, source, avoid, onSide);
    if (winner !== null) {
      return { store: winner.entity, goodType, shortfall: pickTarget - pickHave };
    }
    if (holding !== null) unsourced?.push(goodType);
    lastIndex = pick;
    lastHave = pickHave;
    lastTarget = pickTarget;
  }
}

/** The source nearest `workplace`'s door, where the original's search starts, by the walk from it. */
function nearestFromDoor(
  plan: PlannerContext,
  workplace: Entity,
  band: InteractionCellIndex,
  source: (e: Entity) => typeof QUALIFIES | null,
  avoid: ((cell: NodeId) => boolean) | undefined,
  onSide: (store: Entity) => boolean,
) {
  const { world, ctx, terrain, here, targets } = plan;
  const door = interactionCell(world, ctx, terrain, workplace, here);
  return band.nearest(
    here,
    planRank(plan, door),
    source,
    targets.bands.goodsGate(door, plan.owner, plan.limit ?? undefined),
    avoid,
    onSide,
  );
}

/** Whether no store on the seeker's side or unowned lends `goodType`, so no source can pass the
 *  side filter and the search would scan the whole band for nothing. An unowned seeker keeps the search. */
function sideLendsNone(plan: PlannerContext, goodType: number): boolean {
  return (
    plan.owner !== undefined && !FetchableStock.of(plan.world, plan.ctx).exceeds(plan.owner, goodType, 0)
  );
}

/** Whether short input `a` fills less of its target than `b` (`have / target` compared by
 *  cross-multiplication, so the rank stays in integers), the earlier recipe index breaking a tie. */
function ranksBefore(
  haveA: number,
  targetA: number,
  indexA: number,
  haveB: number,
  targetB: number,
  indexB: number,
): boolean {
  const a = haveA * targetB;
  const b = haveB * targetA;
  return a !== b ? a < b : indexA < indexB;
}

/**
 * The finished output a worker should haul out of its own workplace, or null when it holds none another
 * store can accept beyond what settlers already walking to it claimed. Original behavior: the workshop's
 * carrier takes a full output shelf first, else the output it holds most of, the lowest id on a tie.
 * Departure: the original takes the highest-id full shelf every time, and a workshop refills the shelf it
 * just lost a unit from before the carrier is back, so that rule keeps every other full product waiting
 * for good; a random full shelf goes instead. The original tries only that full shelf and then the
 * most-stocked output, idling when neither has a consumer; here the next deliverable output goes.
 */
export function workplaceOutputToHaul(
  deliverable: (goodType: number) => boolean,
  world: World,
  ctx: SystemContext,
  supply: SupplyTally,
  workplace: Entity,
): number | null {
  const stock = world.get(workplace, Stockpile).amounts;
  const produces = buildingProduces(world, ctx, workplace);
  const made = mergedRecipeOf(world, ctx, workplace)?.outputs.map((o) => o.goodType) ?? [];
  const full: number[] = [];
  let most: number | null = null;
  let mostAmount = 0;
  for (const goodType of produces.length > 0 ? produces : made) {
    const amount = stock.get(goodType) ?? 0;
    if (amount <= supply.reservedAt(workplace, goodType)) continue; // none a walker has not claimed
    if (!isWorkplaceOutput(world, ctx, workplace, goodType)) continue;
    // The routing itself excludes this producer as a sink.
    if (!deliverable(goodType)) continue;
    if (amount >= stockCapacity(world, ctx, workplace, goodType)) full.push(goodType);
    else if (most === null || amount > mostAmount || (amount === mostAmount && goodType < most)) {
      most = goodType;
      mostAmount = amount;
    }
  }
  if (full.length > 1) return full[ctx.rng.int(full.length)] ?? null;
  return full[0] ?? most;
}
