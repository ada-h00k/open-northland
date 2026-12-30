import type { Recipe } from '@open-northland/data';
import {
  Building,
  CARRY_CAPACITY,
  inPastimeChat,
  keepsStorageMinimums,
  mayUseStore,
  Owner,
  ownerOf,
  Resting,
  Stockpile,
  setStockAmount,
} from '../../../../../components/index.js';
import { mergeRecipes } from '../../../../../core/content-index/production.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import { groundDistance, workplaceHuntingGround } from '../../../../conflict/hunting/index.js';
import type { SystemContext } from '../../../../context.js';
import { hunterHouseOf } from '../../../../economy/house-game.js';
import {
  claimProductionCycle,
  productionAssignmentsInto,
} from '../../../../economy/production/assignments.js';
import {
  isYardBuilt,
  outputRoomForCycles,
  shelfBlockedOutputs,
  skipUnfundedRecipe,
  unitsInWayOfCycle,
} from '../../../../economy/production.js';
import { operatorRecipeEnabled } from '../../../../progression/index.js';
import { houseNationOf } from '../../../../readviews/house.js';
import { vehicleHouseOfGood } from '../../../../readviews/index.js';
import { planGossipIdle } from '../../../../social/index.js';
import { entityNode } from '../../../../spatial/nodes.js';
import { assignedWorkers } from '../../../../stores/assigned-workers.js';
import {
  isWorkplaceOperator,
  marketOf,
  mergedRecipeOf,
  nationBillsOf,
  presentOperatorsInto,
  type StaffedScratch,
  stockCapacity,
} from '../../../../stores/index.js';
import { type WorkshopWorkforce, workshopWorkforce } from '../../../../stores/workshop-workforce.js';
import { carryCapacityOf } from '../../../../vehicles/hauling-cart.js';
import { liftStandOf, walkFetchInput, walkPickupBatch } from '../../../atomics/lift.js';
import { atOrWalk, standsAt } from '../../../atomics/start.js';
import { enterBuilding } from '../../../enter-building.js';
import type { PlannerContext } from '../../../planner/context.js';
import {
  type IdleStands,
  idleReplanPeriodOf,
  ownedByMachine,
  standsStillForMachine,
} from '../../../planner/idle-replan.js';
import type { PlannerSpacing } from '../../../planner/spacing.js';
import {
  boundWorkplaceTarget,
  interactionCell,
  storageAtMinimum,
  unclaimedStockOf,
} from '../../../targets/index.js';
import { loiterCell } from '../../spacing.js';
import { deliverableGoodProbe, sinkRoomFor } from '../delivery-targets.js';
import { haulFlagArea, waitAtHaulFlag } from '../haul-flag-area.js';
import { planVehicleYard, settleVehicleYard } from '../vehicle-yard.js';
import { carrierInputSource, loadsOutputBeforeFetch } from './cart-supply.js';
import { startCraftAtomic } from './craft.js';
import {
  type InputShortfall,
  type MissingInputSource,
  nearestMissingInputSource,
  operatorRecipes,
  workplaceOutputToHaul,
  workSeatCount,
} from './supply.js';

/** Seats claimed during this planner pass, including workers still approaching. */
export interface WorkSeats {
  claimed: number;
}

/** A supply errand stamped during this planner pass, after the pass's crew index was taken. */
interface PassErrand {
  readonly workplace: Entity;
  readonly goodType: number;
  readonly amount: number;
}

/** Per-planner-pass seat claims, crew recipes and inbound loads, indexed only when a workshop needs them. */
export class WorkSeatClaims {
  private readonly seats = new Map<Entity, WorkSeats>();
  private workforce: WorkshopWorkforce | undefined;
  private readonly recipesByWorkplace = new Map<Entity, Recipe[]>();
  private readonly errands = new Map<Entity, PassErrand>();
  /** Units the pass's errands bring, per workplace and good. */
  private readonly errandUnits = new Map<Entity, Map<number, number>>();
  /** The settler {@link inboundOf} asks for, read by the one skip filter the pass keeps. */
  private asker: Entity | undefined;
  private readonly skipsLoad = (settler: Entity): boolean =>
    settler === this.asker || this.errands.has(settler);

  /** `keepsSeat` says whether a crafter keeps its clip through this pass without being visited. */
  constructor(private readonly keepsSeat: (e: Entity) => boolean) {}

  /** New batch seats claimed this pass, separate from reservations of existing batches. */
  seatsAt(workplace: Entity): WorkSeats {
    let seats = this.seats.get(workplace);
    if (seats === undefined) {
      seats = { claimed: 0 };
      this.seats.set(workplace, seats);
    }
    return seats;
  }

  private readonly batches = new Map<Entity, number[]>();

  /** Claim a running batch of `workplace` for `operator`: its index in the workplace's `Production`
   *  cycles, or a negative number when none is left for him. */
  claimBatch(world: World, ctx: PlannerContext['ctx'], workplace: Entity, operator: Entity): number {
    // The planner runs ahead of production, so a batch's clock reads as the previous tick left it.
    const batchTick = ctx.tick - 1;
    let claimed = this.batches.get(workplace);
    if (claimed === undefined) {
      claimed = [];
      const present = presentOperatorsInto(world, ctx, workplace, claimCrew);
      if (present.kind === 'staffed') {
        const assignments = productionAssignmentsInto(
          world,
          ctx,
          workplace,
          present.operators,
          claimBatches,
          batchTick,
        );
        for (let i = 0; i < present.operators.length; i++) {
          const worker = present.operators[i];
          const batch = assignments[i];
          if (worker !== undefined && batch !== undefined && batch >= 0 && this.keepsSeat(worker))
            claimed.push(batch);
        }
      }
      this.batches.set(workplace, claimed);
    }
    return claimProductionCycle(world, ctx, workplace, operator, claimed, batchTick);
  }

  recipesFor(world: World, ctx: PlannerContext['ctx'], workplace: Entity): readonly Recipe[] {
    let recipes = this.recipesByWorkplace.get(workplace);
    if (recipes === undefined) {
      this.workforce ??= workshopWorkforce(world, ctx);
      const selected = new Set<Recipe>();
      const operators = this.workforce.operatorsAt(workplace);
      for (let i = 0; i < operators.length; i++) {
        const worker = operators[i] as Entity;
        const workerRecipes = operatorRecipes(world, ctx, workplace, worker);
        for (let j = 0; j < workerRecipes.length; j++) selected.add(workerRecipes[j] as Recipe);
      }
      recipes = [...selected];
      this.recipesByWorkplace.set(workplace, recipes);
    }
    return recipes;
  }

  /**
   * The recipe a bound carrier restocks `workplace` against: its crew's selected recipes merged, so an input
   * no operator there may use, every product of it stopped, stays in storage for the seat's other consumers
   * and sites. A crew that also builds vehicles draws on the shelf for their bills too ({@link yardCrewSupply}).
   * The whole shop while no operator is employed there. Our rule: the original's carrier restocking to
   * capacity is observed, its regard for stopped products is not.
   */
  carrierRecipe(world: World, ctx: PlannerContext['ctx'], workplace: Entity): Recipe | undefined {
    const whole = mergedRecipeOf(world, ctx, workplace);
    if (whole === undefined) return undefined;
    if (marketOf(world, ctx, workplace) !== undefined) return marketSupply(world, ctx, workplace, whole);
    this.workforce ??= workshopWorkforce(world, ctx);
    if (this.workforce.operatorsAt(workplace).length === 0) return whole;
    const crew = this.recipesFor(world, ctx, workplace);
    if (crew.length === 0) return NO_SUPPLY;
    if (crew.some((recipe) => isYardBuilt(ctx, recipe)))
      return yardCrewSupply(world, ctx, workplace, whole, crew);
    return mergedRotation(crew);
  }

  /** Record `settler`'s errand stamped this pass; it replaces whatever the index held for that settler. */
  noteErrand(settler: Entity, errand: PassErrand): void {
    const replaced = this.errands.get(settler);
    if (replaced !== undefined) this.addErrandUnits(replaced, -replaced.amount);
    this.errands.set(settler, errand);
    this.addErrandUnits(errand, errand.amount);
  }

  /** Units other settlers are bringing to `workplace`: the index's live loads plus the errands stamped
   *  this pass, each settler counted once. The asker is re-planning, so its own indexed errand is gone. */
  inboundOf(plan: PlannerContext, workplace: Entity, goodType: number): number {
    this.workforce ??= workshopWorkforce(plan.world, plan.ctx);
    this.asker = plan.entity;
    const units = this.workforce.incomingOf(workplace, goodType, this.skipsLoad);
    return units + (this.errandUnits.get(workplace)?.get(goodType) ?? 0);
  }

  private addErrandUnits(errand: PassErrand, units: number): void {
    let byGood = this.errandUnits.get(errand.workplace);
    if (byGood === undefined) {
      byGood = new Map();
      this.errandUnits.set(errand.workplace, byGood);
    }
    byGood.set(errand.goodType, (byGood.get(errand.goodType) ?? 0) + units);
  }
}

// The crew and assignment lists one claim reads and drops.
const claimCrew: StaffedScratch = { kind: 'staffed', operators: [] };
const claimBatches: number[] = [];

/** An operator fetches against its own recipe amounts and a carrier restocks to capacity, neither counting
 *  the units other settlers are bringing: the original's producer fetches with no regard to them. */
const OWN_SHORTFALL: InputShortfall = { restockToCapacity: false };
const CARRIER_SHORTFALL: InputShortfall = { restockToCapacity: true };
/** A crew that may make nothing here wants no input brought. */
const NO_SUPPLY: Recipe = { inputs: [], outputs: [], ticks: 1 };

/**
 * `whole`, the shop's merged recipe, without the inputs neither a recipe of `crew` nor the bill of a vehicle
 * it builds takes: a vehicle's recipe lists no inputs, its goods stand in its yard house's bill. A bill's good
 * that is no recipe input of the shop, as a ship's leather, is left to the vehicle's builder to fetch.
 */
function yardCrewSupply(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  whole: Recipe,
  crew: readonly Recipe[],
): Recipe {
  const bills = nationBillsOf(world, ctx.content, houseNationOf(ctx.content, world.get(workplace, Building)));
  const taken = new Set<number>();
  for (const { inputs, outputs } of crew) {
    for (const { goodType } of inputs) taken.add(goodType);
    for (const { goodType } of outputs) {
      const yard = vehicleHouseOfGood(ctx.content, goodType);
      const bill = yard === undefined ? undefined : bills.get(yard);
      for (const line of bill ?? []) taken.add(line.goodType);
    }
  }
  return { ...whole, inputs: whole.inputs.filter(({ goodType }) => taken.has(goodType)) };
}

/**
 * What a market's crew fetches of its `orders`: every good on sale but those its owner's storehouses hold
 * no more of than the owner's storage minimum, wherever the unit would come from. The minimum is how a
 * player says what a sale may not touch.
 */
export function marketSupply(
  world: World,
  ctx: PlannerContext['ctx'],
  house: Entity,
  orders: Recipe,
): Recipe {
  const owner = ownerOf(world, house);
  if (owner === undefined || !keepsStorageMinimums(world, owner)) return orders;
  const spare = orders.inputs.filter((line) => !storageAtMinimum(world, ctx, owner, line.goodType));
  return spare.length === orders.inputs.length ? orders : { ...orders, inputs: spare };
}

/** A human seat's loitering worker is not idle to the planner, so its ladder runs every tick. */
const LOITER_PLAN_PERIOD_TICKS = 1;

/**
 * Run the self-service producer loop: advance running batches, supply open products, claim a new batch
 * seat, clear a full slot, haul an output out, then loiter by the door with nothing to do. Original
 * behavior: a producer fetches a missing input of its own recipe itself, whatever other settlers are
 * bringing, and never waits inside for them.
 *
 * Source basis: a workshop stopping on a full product slot and resuming once a unit leaves is observed
 * original behavior, and every craft trade carries `jobtypes.ini` `baseatomics 6`, which grants the
 * pickup/pileup atomics 22/23, so a craftsman may make its own trip. Trip scheduling is unknown, so the
 * rung order here, and sending out a craftsman whose ware the shelf cannot start, are approximations.
 */
export function planProducer(
  plan: PlannerContext,
  workplace: Entity,
  seatClaims: WorkSeatClaims,
  spacing: PlannerSpacing,
  idle?: IdleStands,
): void {
  const { world, ctx } = plan;
  const recipe = mergedRecipeOf(world, ctx, workplace);
  if (recipe === undefined) return;

  settleVehicleYard(plan, workplace);
  // A running batch is this operator's alone, so it is finished before the rotation's vehicle turn.
  const seats = seatClaims.seatsAt(workplace);
  const batch = seatClaims.claimBatch(world, ctx, workplace, plan.entity);
  if (batch >= 0) {
    holdInsideWorkplace(plan, workplace, seats, idle);
    return;
  }
  if (resumeInputFetch(plan, workplace, seatClaims.recipesFor(world, ctx, workplace), seatClaims)) return;
  // A vehicle turn is worked outside on a yard site, so it comes before any new seat is claimed.
  if (planVehicleYard(plan, workplace, spacing, idle)) return;

  const own = operatorRecipes(world, ctx, workplace, plan.entity);

  // A startable cheap recipe must not consume every unit while another open recipe of the crew waits for
  // more of that input, so a worker with no batch to advance brings a missing unit first, unless a
  // colleague already brings it. Approximation: this runs before the seat claim, so an operator whose
  // own recipe could start may fetch a colleague's.
  const crewShortfall: InputShortfall = {
    restockToCapacity: false,
    inbound: (good) => seatClaims.inboundOf(plan, workplace, good),
  };
  // Every search below asks from the same door under the same claims until one finds a source, so a good
  // one of them found no source for is not searched again.
  const unsourced: number[] = [];
  for (const candidate of seatClaims.recipesFor(world, ctx, workplace)) {
    if (!operatorRecipeEnabled(world, ctx, workplace, plan.entity, candidate)) continue;
    if (outputRoomForCycles(world, ctx, workplace, candidate) <= 0) continue;
    const source = nearestMissingInputSource(plan, workplace, candidate, crewShortfall, undefined, unsourced);
    if (source !== null) {
      routeToInputSource(plan, workplace, source, seatClaims);
      return;
    }
  }

  skipUnfundedRecipe(world, ctx, workplace, plan.entity, own, crewShortfall.inbound);

  if (seats.claimed < workSeatCount(world, ctx, workplace, own)) {
    seats.claimed += 1;
    holdInsideWorkplace(plan, workplace, seats, idle);
    return;
  }

  // A full output slot still outranks topping up inputs for products that cannot currently be shelved.
  const blocked = blockedOutputToHaul(plan, workplace);
  if (blocked !== null) {
    walkPickupBatch(plan, workplace, blocked);
    return;
  }

  // Supply reads the operator's own recipe rotation, so a coin-pinned minter fetches for its own ware
  // first; an operator that has earned no product here keeps the whole-shop view.
  const supply = own.length === 0 ? recipe : mergedRotation(own);

  const source = nearestMissingInputSource(plan, workplace, supply, OWN_SHORTFALL, undefined, unsourced);
  if (source !== null) {
    routeToInputSource(plan, workplace, source, seatClaims);
    return;
  }

  // A craftsman with no seat and no input to fetch carries its own output out, since the workshop's
  // carrier also serves the settlement and may not return before the output stock fills.
  if (haulWorkplaceOutput(plan, workplace)) return;
  // A craftsman without a seat adds no production at the door, so it may loiter beside it.
  loiterByDoor(plan, workplace, spacing, false, idle);
}

/**
 * The indoor half of a hunter's round at the hunters' house he is posted at: dress a body on the shelf, carry
 * out a ware whose full shelf stops the dressing, or with no store to take it throw its surplus away, or fetch
 * a body lying dropped somewhere. False with none of it to do, which leaves him to his kill and the hunt. Unlike
 * a craftsman he carries no other ware out.
 */
export function planHunterHouse(
  plan: PlannerContext,
  seatClaims: WorkSeatClaims,
  idle?: IdleStands,
): boolean {
  const { world, ctx, entity } = plan;
  if (hunterHouseOf(world, ctx, entity) === null) return false;
  const house = boundWorkplaceTarget(world, ctx, entity, plan.jobType, plan.tribe);
  const recipe = house === null ? undefined : mergedRecipeOf(world, ctx, house);
  if (house === null || recipe === undefined) return false;

  const seats = seatClaims.seatsAt(house);
  if (seatClaims.claimBatch(world, ctx, house, entity) >= 0) {
    holdInsideWorkplace(plan, house, seats, idle);
    return true;
  }
  if (seats.claimed < workSeatCount(world, ctx, house, operatorRecipes(world, ctx, house, entity))) {
    seats.claimed += 1;
    holdInsideWorkplace(plan, house, seats, idle);
    return true;
  }
  const blocked = blockedOutputToHaul(plan, house);
  if (blocked !== null) {
    walkPickupBatch(plan, house, blocked);
    return true;
  }
  if (throwSurplusAway(world, ctx, house, recipe)) {
    holdInsideWorkplace(plan, house, seats, idle);
    return true;
  }
  const dropped = nearestMissingInputSource(plan, house, recipe, {
    restockToCapacity: false,
    inbound: (good) => seatClaims.inboundOf(plan, house, good),
  });
  if (dropped === null || !liesInHuntingGround(plan, house, dropped.store)) return false;
  routeToInputSource(plan, house, dropped, seatClaims);
  return true;
}

/** Make room for one more batch on each full shelf that stops `house`, as long as another ware of its `recipe`
 *  has room: a ware nobody has a place for costs him no hunt for the other (our rule). Whether he did. */
function throwSurplusAway(world: World, ctx: SystemContext, house: Entity, recipe: Recipe): boolean {
  const full = shelfBlockedOutputs(world, ctx, house);
  if (full.length === 0 || full.length >= recipe.outputs.length) return false;
  const { amounts } = world.get(house, Stockpile);
  const left = recipe.outputs
    .filter(({ goodType }) => full.includes(goodType))
    .map((output) => ({
      good: output.goodType,
      units: (amounts.get(output.goodType) ?? 0) - unitsInWayOfCycle(world, ctx, house, recipe, output),
    }));
  if (left.some(({ units }) => units < 0)) return false;
  for (const { good, units } of left) setStockAmount(world, house, good, units);
  return true;
}

/** Whether `pile` lies in the ground hunted from `house`: a body beyond it is not worth the hunt it costs. */
function liesInHuntingGround(plan: PlannerContext, house: Entity, pile: Entity): boolean {
  const { world, terrain } = plan;
  const ground = workplaceHuntingGround(world, terrain, house);
  return (
    ground !== null &&
    groundDistance(terrain, ground.anchorCell, entityNode(world, terrain, pile)) <= ground.radius
  );
}

/** A node of {@link mergedRotation}'s memo: the merge of the recipe run that led here, and the runs that
 *  extend it by one recipe. */
interface RotationMerge {
  merged: Recipe | undefined;
  readonly longer: WeakMap<Recipe, RotationMerge>;
}

const rotationMerges = new WeakMap<Recipe, RotationMerge>();

/** {@link mergeRecipes} of an operator's rotation, memoized by its content-owned recipes in order, so a
 *  producer's every plan does not rebuild the same union. */
function mergedRotation(own: readonly Recipe[]): Recipe {
  let level = rotationMerges;
  let node: RotationMerge | undefined;
  for (let i = 0; i < own.length; i++) {
    const recipe = own[i] as Recipe;
    node = level.get(recipe);
    if (node === undefined) {
      node = { merged: undefined, longer: new WeakMap() };
      level.set(recipe, node);
    }
    level = node.longer;
  }
  if (node === undefined) return mergeRecipes(own);
  node.merged ??= mergeRecipes(own);
  return node.merged;
}

/**
 * Ferry inputs and outputs for a carrier bound to a recipe workplace, or carry a self-filling house's
 * goods out. Input slots are topped up before output is removed so the operators do not starve
 * (original behavior), except by a carrier with a cart that takes the output along on its way to the
 * inputs ({@link loadsOutputBeforeFetch}). A carrier holding a pickup flag takes a missing input from the
 * piles and stores around it before those elsewhere (owner ruling) and waits at the flag when idle.
 */
export function planWorkshopSupplier(
  plan: PlannerContext,
  workplace: Entity,
  seatClaims: WorkSeatClaims,
  spacing: PlannerSpacing,
  idle: IdleStands,
): void {
  const { world, ctx } = plan;
  const recipe = mergedRecipeOf(world, ctx, workplace);
  const supply = seatClaims.carrierRecipe(world, ctx, workplace);
  const area = haulFlagArea(plan);
  if (supply !== undefined) {
    if (resumeInputFetch(plan, workplace, [supply], seatClaims)) return;
    const source = carrierInputSource(plan, workplace, supply, CARRIER_SHORTFALL);
    if (source !== null) {
      if (
        loadsOutputBeforeFetch(plan, workplace, seatClaims, supply, source) &&
        haulWorkplaceOutput(plan, workplace)
      )
        return;
      routeToInputSource(plan, workplace, source, seatClaims);
      return;
    }
  }

  if (haulWorkplaceOutput(plan, workplace)) return;
  // A carrier that is itself the workplace's operator keeps standing on the door so the production
  // presence gate still fires; one at a workshop run by other operators, or at a house that fills
  // itself, drives nothing and may loiter.
  const drivesProduction = recipe !== undefined && isWorkplaceOperator(world, ctx, workplace, plan.jobType);
  if (area === null || drivesProduction) {
    loiterByDoor(plan, workplace, spacing, drivesProduction, idle);
    return;
  }
  waitAtHaulFlag(plan, area.flag);
  // A machine seat's carrier waiting at its flag waits for its idle beat.
  if (standsStillForMachine(world, plan.entity)) idle.stand(plan.entity, false);
}

/**
 * Lift what the worker came to `source` for: a fetch ends with the good in hand, whatever input the workshop
 * has come to lack more on the way, since a fresh pick at the source's door turns him back empty-handed. Not
 * once the source lends none or is no longer shared with him, no recipe of `recipes` takes the good, or its
 * shelf is full.
 */
function resumeInputFetch(
  plan: PlannerContext,
  workplace: Entity,
  recipes: readonly Recipe[],
  seatClaims: WorkSeatClaims,
): boolean {
  const { world, ctx, entity, here, supply } = plan;
  const fetch = supply.releasedFetchOf(entity);
  if (fetch === null || fetch.run.site !== workplace) return false;
  const { goodType } = fetch.run;
  const { source } = fetch.claim;
  if (fetch.claim.goodType !== goodType || !world.isAlive(source)) return false;
  if (!mayUseStore(world, plan.owner, source)) return false;
  if (!standsAt(world, entity, here, liftStandOf(plan, source))) return false;
  const shortfall =
    stockCapacity(world, ctx, workplace, goodType) -
    (world.get(workplace, Stockpile).amounts.get(goodType) ?? 0);
  if (shortfall <= 0 || unclaimedStockOf(world, ctx, supply, source, goodType) <= 0) return false;
  if (!recipes.some((recipe) => recipe.inputs.some((input) => input.goodType === goodType))) return false;
  routeToInputSource(plan, workplace, { store: source, goodType, shortfall: fetch.run.amount }, seatClaims);
  return true;
}

/**
 * Send the worker to lift one carry-load of a missing input out of `source`'s store. A trip carries a
 * single unit whoever makes it, craftsman or bound carrier: the original reserves exactly one against both
 * ends of the walk before it sets off (+1 at the work house, -1 at the source), so a recipe wanting two of
 * a good is two walks. A bound carrier who has earned a pair brings that many, and one pulling its hauling
 * cart brings the input's whole shortfall up to the cart's room in one (named additions).
 */
export function routeToInputSource(
  plan: PlannerContext,
  workplace: Entity,
  source: MissingInputSource,
  seatClaims: WorkSeatClaims,
): void {
  const { world, ctx, entity } = plan;
  const amount = Math.max(
    CARRY_CAPACITY,
    Math.min(carryCapacityOf(world, ctx.content, entity), source.shortfall),
  );
  stampInputErrand(plan, seatClaims, workplace, source.goodType, amount);
  walkFetchInput(plan, source.store, source.goodType, amount);
}

/** Commit the settler to bringing `amount` of `goodType` to `workplace`, for the supply tally and for
 *  the colleagues planned later in this pass. */
export function stampInputErrand(
  plan: PlannerContext,
  seatClaims: WorkSeatClaims,
  workplace: Entity,
  goodType: number,
  amount: number,
): void {
  plan.supply.stampSupplyRun(plan.entity, { site: workplace, goodType, amount });
  seatClaims.noteErrand(plan.entity, { workplace, goodType, amount });
}

/**
 * Stand on the workplace's door and step inside; that door presence is what drives the production gate.
 * The displayed clip follows the production system's batch assignment. Without `seats` it waits inside
 * with nothing to show; `idle` keeps that wait through idle beats.
 */
function holdInsideWorkplace(
  plan: PlannerContext,
  workplace: Entity,
  seats?: WorkSeats,
  idle?: IdleStands,
): void {
  const { world, ctx, terrain, entity, here } = plan;
  const entering = world.tryGet(entity, Resting)?.at !== workplace;
  enterBuilding(world, entity, workplace, here, interactionCell(world, ctx, terrain, workplace, here), () => {
    idle?.stand(entity, false);
    if (seats === undefined) return;
    if (entering) {
      // Arrival changes canonical operator order; refresh the seated crew without handing out their
      // already-claimed seats a second time in this planner pass.
      const workers = assignedWorkers(world, workplace);
      for (let i = 0; i < workers.length; i++) {
        const worker = workers[i] as Entity;
        if (world.tryGet(worker, Resting)?.at === workplace) startCraftAtomic(world, ctx, worker, workplace);
      }
    } else startCraftAtomic(world, ctx, entity, workplace);
  });
}

/**
 * Loiter beside the workplace door rather than on it, so a bound worker with nothing to do neither runs
 * the craft nor hides indoors, and may strike up an idle chat with a nearby idler. One that drives the
 * craft by its presence stands on the door in view, where the operator gate counts it. Unowned fixtures
 * keep the wait-inside behaviour so their state hashes stay byte-identical. With `idle`, a machine seat's
 * loiterer beside the door, or chatting, waits for its idle beat.
 */
export function loiterByDoor(
  plan: PlannerContext,
  workplace: Entity,
  spacing: PlannerSpacing,
  drivesProduction: boolean,
  idle?: IdleStands,
): void {
  const { world, ctx, terrain, entity, here } = plan;
  if (!world.has(entity, Owner)) {
    holdInsideWorkplace(plan, workplace);
    return;
  }
  const door = interactionCell(world, ctx, terrain, workplace, here);
  if (drivesProduction) {
    atOrWalk(world, entity, here, door, () => {});
    return;
  }
  // A pastime chat is as idle as loitering, so one it walked off to join is not cut short by the walk back;
  // a machine seat's chatter waits for its idle beat, as one in the idle tail does.
  if (inPastimeChat(world, entity)) {
    if (idle !== undefined && ownedByMachine(world, entity)) idle.stand(entity, false);
    return;
  }
  const stand = loiterCell(world, terrain, entity, here, door, spacing);
  atOrWalk(world, entity, here, stand, () => {
    const onBeat = idle !== undefined && ownedByMachine(world, entity);
    const { x, y } = terrain.coordsOf(here);
    const period = onBeat ? idleReplanPeriodOf(world, entity) : LOITER_PLAN_PERIOD_TICKS;
    planGossipIdle(world, ctx, entity, plan.identity, x, y, plan.gossipCandidates, period);
    if (onBeat && standsStillForMachine(world, entity)) idle.stand(entity, false);
  });
}

/** A deliverable output whose full shelf stops `workplace`, at random among several like
 *  {@link workplaceOutputToHaul}'s full shelves, so the first product is not always the one cleared. */
export function blockedOutputToHaul(plan: PlannerContext, workplace: Entity): number | null {
  return oneToHaul(plan, shelfBlockedOutputs(plan.world, plan.ctx, workplace));
}

/** One of `goods` that some store takes, at random among several, or null. */
export function oneToHaul(plan: PlannerContext, goods: readonly number[]): number | null {
  if (goods.length === 0) return null;
  const deliverable = goods.filter(deliverableGoodProbe(plan));
  if (deliverable.length > 1) return deliverable[plan.ctx.rng.int(deliverable.length)] ?? null;
  return deliverable[0] ?? null;
}

/** Lift one carry-load of an output out of the workplace, claimed and no more than its store has room
 *  for; the delivery rung routes it there. */
export function haulWorkplaceOutput(plan: PlannerContext, workplace: Entity): boolean {
  const output = workplaceOutputToHaul(
    deliverableGoodProbe(plan),
    plan.world,
    plan.ctx,
    plan.supply,
    workplace,
  );
  if (output === null) return false;
  walkPickupBatch(plan, workplace, output, undefined, sinkRoomFor(plan, output));
  return true;
}
