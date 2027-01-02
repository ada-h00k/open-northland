import { PRAYER_SITE, type Recipe } from '@open-northland/data';
import {
  Building,
  Carrying,
  IdleStand,
  JobAssignment,
  marketDealsOf,
  ownerOf,
  ownersCompatible,
  Person,
  PickupClaim,
  Production,
  ProductionCounters,
  productionCountOf,
  Settler,
  SiteAssignment,
  Stockpile,
  SupplyRun,
  UnderConstruction,
} from '../../components/index.js';
import { CIVILIST_JOB } from '../../core/content-index/jobs.js';
import { contentIndex } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import {
  type GatheringTrade,
  gatherGoodOpen,
  gatheringTradeOf,
  jobGatherGoods,
  jobGathersGood,
} from '../economy/gather-goods.js';
import { gameWaitsAt, hunterHouseOf } from '../economy/house-game.js';
import { batchWorkedBy, productionAssignmentsInto } from '../economy/production/assignments.js';
import { craftablePool } from '../economy/production/craftable-pool.js';
import { canStartCycle, outputRoomForCycles, waitingForRecipeInput } from '../economy/production/cycles.js';
import { sandstormPowerOf, stormChargeOf } from '../economy/production/storm-charge.js';
import { liveHaulFlag, liveWorkFlag } from '../economy/work-flag.js';
import { zoneRefusedWalk } from '../forbidden-zone/index.js';
import { doesPriestTask, graceHold, holdsBlessingOil, templeHasOil } from '../lifecycle/temple/index.js';
import { slayWaresWithoutRoom } from '../livestock/index.js';
import { marketPurseFull, marketWorkOf } from '../market/index.js';
import { operatorRecipeEnabled } from '../progression/index.js';
import { jobCanBuild } from '../settlers/atomics/start.js';
import {
  siteBehindZone,
  strandedPost,
  strandedWorkplaceDoor,
  zoneKeepsFrom,
} from '../settlers/drives/cut-off.js';
import { carriedGoodForm } from '../settlers/drives/economy/delivery-targets.js';
import { isBoundToStorageSink } from '../settlers/drives/economy/store-policy.js';
import { StoreSinks } from '../settlers/targets/stores/sinks.js';
import { navigationLimitFor } from '../signposts/index.js';
import {
  collectSupplyTally,
  isCarrierJob,
  isWorkplaceOperator,
  isWorkplaceOutput,
  marketOf,
  mayFetchGoodFrom,
  presentOperatorsInto,
  recipesByProductOf,
  type StaffedScratch,
  stockCapacity,
  workplaceStocksGood,
  workplaceStoredGoods,
} from '../stores/index.js';
import { isFinishedPrayerSite } from './buildings.js';
import { constructionSupply } from './construction-supply.js';
import { gatherWorkStatus } from './gather-work-status.js';
import { GoodSources } from './good-sources.js';
import { type HerdHold, herdHoldOf } from './herd-hold.js';
import { isPriestJob, isScoutJob } from './jobs.js';
import { settlerIdentity } from './people/identity.js';
import { personJobOf } from './people/stage.js';
import { inputReach, type StoreReach, storeReach } from './store-reach.js';

export interface MissingWorkInput {
  readonly goodType: number;
  readonly required: number;
  readonly available: number;
  readonly missing: number;
  /** Where the worker's side keeps or brings in the input, as its fetch from the workplace door searches
   *  ({@link inputReach}): a store lending a unit, or a workplace turning it out or a gatherer of it, as
   *  {@link producedLandings} lists them. */
  readonly source: StoreReach;
  /** The kind of trade that gathers the input off the map when no building type makes it, so only a
   *  gatherer of that trade supplies it; null otherwise. */
  readonly gatheredBy: GatheringTrade | null;
}

export interface BlockedWorkOutput {
  readonly goodType: number;
  readonly required: number;
  readonly available: number;
  readonly capacity: number;
  /** Where the worker's side has stores that take the product in the form it is carried. */
  readonly destination: StoreReach;
}

/** Selected-worker diagnostics are derived on demand, never persisted or used by the planner. */
export type WorkStatus =
  | { readonly kind: 'crafting'; readonly goodType: number }
  | {
      readonly kind: 'waitingInput';
      readonly goodType: number;
      /** The inputs short of the recipe that nobody is on his way to fetch or bringing. */
      readonly missingInputs: readonly MissingWorkInput[];
    }
  | { readonly kind: 'outputFull'; readonly outputs: readonly BlockedWorkOutput[] }
  /** The house's sandstorm is charged in full, so its workers rest until it is called. */
  | { readonly kind: 'stormCharged' }
  /** A breeder whose herd keeps it from breeding, and no other product of its waits for inputs. */
  | ({ readonly kind: 'herdNotReady' } & HerdHold)
  | { readonly kind: 'nothingSelected' }
  | { readonly kind: 'productsLocked'; readonly goodTypes: readonly number[] }
  | {
      readonly kind: 'noEligibleResource';
      readonly goodTypes: readonly number[];
      readonly scope: 'workArea' | 'map';
    }
  | { readonly kind: 'resourceRouteBlocked'; readonly goodTypes: readonly number[] }
  | {
      readonly kind: 'noOutputDestination';
      readonly goodType: number;
      /** `outOfReach`: stores would take it, but all of them lie outside the worker's signpost area. */
      readonly reason: 'noStorage' | 'outOfReach' | 'unknown';
    }
  | { readonly kind: 'noWorkplace' }
  | {
      readonly kind: 'unknown';
      readonly reason: 'unsupportedWorkplace' | 'productionGate' | 'gatherSearch' | 'constructionSearch';
    }
  /** A market merchant whose house has no good set to sell or buy and holds all the trade value it may. */
  | { readonly kind: 'marketNoOrders' }
  /** A market merchant with nothing to deal: no good on sale on the shelf at a price worth it, and too
   *  little trade value for a purchase. */
  | { readonly kind: 'marketQuiet' }
  /** A market merchant with goods on sale and no room for the trade value they bring, until a purchase
   *  spends some. */
  | { readonly kind: 'marketPurseFull' }
  /** A builder with no unfinished site on its side to work. */
  | { readonly kind: 'noConstructionSite' }
  /** A builder whose side's building sites wait for goods no store of the side holds. */
  | { readonly kind: 'constructionShort'; readonly goodTypes: readonly number[] }
  | { readonly kind: 'noTool' }
  | { readonly kind: 'noJob' }
  /** An explorer without a workplace waits for the player's next task. */
  | { readonly kind: 'awaitingOrders' }
  | { readonly kind: 'workplaceUnderConstruction' }
  /** The worker's own workplace lies beyond its signpost reach, so it stands lost until the network
   *  reaches the building. */
  | { readonly kind: 'workplaceOutOfReach' }
  /** A carrier holding a pickup flag finds nothing to lift around it. */
  | { readonly kind: 'nothingAtFlag' }
  /** A carrier its ladder left idle: nothing in reach to fetch for its workplace or take to a store. */
  | { readonly kind: 'nothingToCarry' }
  /** A priest waiting in his temple: every soldier round it is blessed. */
  | { readonly kind: 'nobodyToBless' }
  /** His workplace or flag lies in his player's forbidden zone, or behind it. */
  | { readonly kind: 'forbiddenZone' }
  /** A priest waiting for oil neither his temple nor a store in reach has. */
  | { readonly kind: 'noBlessingOil' }
  /** A priest who only gathers grace, while his owner's pool is full. */
  | { readonly kind: 'graceFull' }
  /** A priest who only gathers grace, waiting for the good he burns for it. */
  | { readonly kind: 'noGraceOffering'; readonly goodType: number }
  /** A priest whose owner took every task off him. */
  | { readonly kind: 'noPriestTask' }
  /** A hunter's prey search finds no free game in its hunting ground. */
  | { readonly kind: 'noGame' }
  /** The only game in a hunter's ground stands across a terrain seam or was given up as unreachable. */
  | { readonly kind: 'gameOutOfReach' }
  /** A hunter of a hunters' house at his hunt. While he sets his signs, `trailPct` is how near they have
   *  brought him to his next animal; null while he is after one or on the way home with it. */
  | { readonly kind: 'hunting'; readonly trailPct: number | null }
  /** A hunter of a hunters' house whose surroundings hold no open ground for its game. */
  | { readonly kind: 'noGameGround' }
  /** No swarm with fish left lies within a fisher's shore search. */
  | { readonly kind: 'noFish' };

/** Read current workplace blockers and a bounded resource search for one selected person. */
export function workStatus(world: World, ctx: SystemContext, entity: Entity): WorkStatus | undefined {
  if (!world.isAlive(entity) || !world.has(entity, Person)) return undefined;
  // A woman's or a child's job is no grown man's trade-less one.
  const jobType = personJobOf(world, ctx.content, entity);
  if (jobType === null || jobType === CIVILIST_JOB) return { kind: 'noJob' };
  const assigned = world.tryGet(entity, JobAssignment)?.workplace;
  const workplace =
    assigned !== undefined && world.isAlive(assigned) && world.has(assigned, Building) ? assigned : undefined;
  const terrain = ctx.terrain;
  if (terrain !== undefined) {
    const limit = navigationLimitFor(world, ctx.content, terrain, entity);
    const post = strandedPost(world, ctx, terrain, entity, limit);
    if (post !== null && zoneKeepsFrom(world, ctx, terrain, entity, post)) return { kind: 'forbiddenZone' };
    const site = world.tryGet(entity, SiteAssignment)?.site;
    if (site !== undefined && siteBehindZone(world, ctx, terrain, entity, site))
      return { kind: 'forbiddenZone' };
    if (zoneRefusedWalk(world, ctx.content, terrain, entity)) return { kind: 'forbiddenZone' };
  }
  if (
    workplace !== undefined &&
    terrain !== undefined &&
    strandedWorkplaceDoor(
      world,
      ctx,
      terrain,
      entity,
      navigationLimitFor(world, ctx.content, terrain, entity),
    ) !== null
  ) {
    return { kind: 'workplaceOutOfReach' };
  }
  if (workplace !== undefined && world.has(workplace, UnderConstruction)) {
    return { kind: 'workplaceUnderConstruction' };
  }
  const gathered = jobGatherGoods(ctx, jobType);
  // A hunter with a body to dress stands where a craftsman does, so its reasons are the workshop's.
  if (gathered.length > 0 && !dressesGame(world, ctx, entity))
    return gatherWorkStatus(world, ctx, entity, workplace, gathered);
  if (jobCanBuild(ctx.content, jobType)) {
    // The walk over the side's sites is for a builder standing idle; a busy one has a site.
    return world.tryGet(entity, IdleStand)?.standing === true
      ? builderWorkStatus(world, ctx, entity)
      : { kind: 'unknown', reason: 'constructionSearch' };
  }
  if (isCarrierJob(ctx, jobType)) {
    if (liveHaulFlag(world, entity) !== undefined) return { kind: 'nothingAtFlag' };
    // A carrier hauls only for the house that hired it.
    if (workplace === undefined) return { kind: 'noWorkplace' };
    const status = carrierWorkStatus(world, ctx, entity, workplace, jobType);
    if (status !== undefined) return status;
  }
  if (workplace === undefined) {
    if (isScoutJob(ctx.content, jobType)) return { kind: 'awaitingOrders' };
    const index = contentIndex(ctx.content);
    const requiresWorkshop = [...index.operatorJobsByBuilding].some(
      ([type, jobs]) => jobs.has(jobType) && (index.recipeByProductByBuilding.get(type)?.size ?? 0) > 0,
    );
    return requiresWorkshop ? { kind: 'noWorkplace' } : { kind: 'unknown', reason: 'unsupportedWorkplace' };
  }
  if (isPriestJob(ctx.content, jobType) && isFinishedPrayerSite(world, ctx, workplace, PRAYER_SITE.temple)) {
    if (!world.has(entity, IdleStand)) return undefined;
    if (!doesPriestTask(world, entity, workplace, 'bless')) {
      if (!doesPriestTask(world, entity, workplace, 'grace')) return { kind: 'noPriestTask' };
      return graceHold(world, ctx, workplace);
    }
    if (!holdsBlessingOil(world, entity) && !templeHasOil(world, workplace)) return { kind: 'noBlessingOil' };
    // Of one who does both, the good he lacks says more than that nobody is hurt.
    const hold = doesPriestTask(world, entity, workplace, 'grace')
      ? graceHold(world, ctx, workplace)
      : undefined;
    return hold?.kind === 'noGraceOffering' ? hold : { kind: 'nobodyToBless' };
  }
  if (!world.has(workplace, Stockpile) || !isWorkplaceOperator(world, ctx, workplace, jobType))
    return { kind: 'unknown', reason: 'unsupportedWorkplace' };
  if (marketOf(world, ctx, workplace) !== undefined) {
    const work = marketWorkOf(world, ctx, workplace);
    if (work.talk !== 'nothing' || work.agreed > 0) return undefined;
    if (marketDealsOf(world, workplace).length === 0) return { kind: 'marketNoOrders' };
    return { kind: marketPurseFull(world, ctx, workplace) ? 'marketPurseFull' : 'marketQuiet' };
  }
  const recipes = recipesByProductOf(world, ctx, workplace);
  if (recipes === undefined) return { kind: 'unknown', reason: 'unsupportedWorkplace' };

  const batch = crafterBatchOf(world, ctx, workplace, entity);
  if (batch !== undefined) return { kind: 'crafting', goodType: batch.goodType };

  const pool = craftablePool(world, ctx, entity, recipes);
  if (pool.length === 0) {
    const selection = world.tryGet(entity, ProductionCounters);
    const allStopped = [...recipes.keys()].every((good) => productionCountOf(selection, good) === 0);
    return allStopped
      ? { kind: 'nothingSelected' }
      : {
          kind: 'productsLocked',
          goodTypes: [...recipes.keys()].filter((good) => productionCountOf(selection, good) > 0),
        };
  }
  const inRotation = rotationOrder(world, entity, pool, recipes);
  let held: PoolEntry | undefined;
  // A breeding recipe the herd holds back waits for animals, not inputs: its breeder fetches none.
  const herdHeld = new Set<PoolEntry>();
  let firstHold: HerdHold | undefined;
  // The wares of a slaughter their full shelves hold back, which the breeder carries out or waits for.
  let slaughterWares: Recipe['outputs'] | undefined;
  for (const entry of inRotation) {
    if (!operatorRecipeEnabled(world, ctx, workplace, entity, entry.recipe)) continue;
    if (canStartCycle(world, ctx, workplace, entry.recipe)) return undefined;
    const herd = herdHoldOf(world, ctx, workplace, entry.recipe);
    if (herd === 'slaughter') {
      const identity = settlerIdentity(world, ctx.content, entity);
      const wares = slayWaresWithoutRoom(world, ctx, workplace, identity, entry.good);
      if (wares.length === 0) return undefined;
      herdHeld.add(entry);
      slaughterWares ??= wares;
      continue;
    }
    if (herd !== null) {
      herdHeld.add(entry);
      firstHold ??= herd;
      continue;
    }
    if (waitingForRecipeInput(world, ctx, workplace, entry.recipe)) {
      held = entry;
      break;
    }
  }
  // The rotation holds its turn on a partly stocked product, so that one is next; otherwise the first
  // product with shelf room is the one waiting for its inputs.
  const waiting =
    held ??
    inRotation.find(
      (entry) => !herdHeld.has(entry) && hasShelfRoom(world, ctx, workplace, entity, entry.recipe),
    );
  if (waiting !== undefined) {
    const stock = world.get(workplace, Stockpile).amounts;
    const supply = collectSupplyTally(world);
    let onTheWay = false;
    const missingInputs = waiting.recipe.inputs.flatMap((input) => {
      const available = stock.get(input.goodType) ?? 0;
      if (available >= input.amount) return [];
      const covered = available + supply.inboundOf(workplace, input.goodType) >= input.amount;
      onTheWay ||= covered;
      return !covered
        ? [
            {
              goodType: input.goodType,
              required: input.amount,
              available,
              missing: input.amount - available,
              source: inputReach(
                world,
                ctx,
                entity,
                workplace,
                input.goodType,
                producedLandings(world, ctx, entity, workplace, input.goodType),
              ),
              gatheredBy: gatheringTradeOf(ctx, input.goodType),
            },
          ]
        : [];
    });
    if (missingInputs.length > 0) return { kind: 'waitingInput', goodType: waiting.good, missingInputs };
    return onTheWay ? undefined : { kind: 'unknown', reason: 'productionGate' };
  }
  if (slaughterWares !== undefined) return fullShelfStatus(world, ctx, entity, workplace, slaughterWares);
  if (firstHold !== undefined) return { kind: 'herdNotReady', ...firstHold };
  const enabled = inRotation.filter((entry) =>
    operatorRecipeEnabled(world, ctx, workplace, entity, entry.recipe),
  );
  if (enabled.length === 0) return { kind: 'productsLocked', goodTypes: pool.slice() };
  const power = sandstormPowerOf(world, ctx, workplace);
  if (power !== undefined && stormChargeOf(world, workplace) >= power.chargeFull)
    return { kind: 'stormCharged' };
  const products = enabled.flatMap((entry) => entry.recipe.outputs);
  return fullShelfStatus(world, ctx, entity, workplace, products);
}

/** What `worker` reads when the shelves of `workplace` have no room for a line of `products`. */
function fullShelfStatus(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  workplace: Entity,
  products: Recipe['outputs'],
): WorkStatus {
  const stock = world.get(workplace, Stockpile).amounts;
  const sinks = StoreSinks.of(world, ctx);
  const outputs = products
    .map((output) => ({
      goodType: output.goodType,
      required: output.amount,
      available: stock.get(output.goodType) ?? 0,
      capacity: stockCapacity(world, ctx, workplace, output.goodType),
    }))
    .filter((output) => output.capacity - output.available < output.required)
    .map((output) => ({
      ...output,
      destination: storeReach(
        world,
        ctx,
        worker,
        sinks.sinks(carriedGoodForm(world, ctx, worker, output.goodType), false),
      ),
    }));
  if (outputs.length === 0) return { kind: 'unknown', reason: 'productionGate' };
  const stranded = outputs.find((output) => output.destination === 'outOfReach');
  return stranded !== undefined
    ? { kind: 'noOutputDestination', goodType: stranded.goodType, reason: 'outOfReach' }
    : { kind: 'outputFull', outputs };
}

/** The delivery reason of a product whose stores do not lie in reach. */
const NO_DESTINATION = { none: 'noStorage', outOfReach: 'outOfReach', undecided: 'unknown' } as const;

/**
 * What leaves `workplace`'s carrier without an errand: a finished product no store takes, else nothing to
 * carry. Undefined while it runs one.
 */
function carrierWorkStatus(
  world: World,
  ctx: SystemContext,
  carrier: Entity,
  workplace: Entity,
  jobType: number,
): WorkStatus | undefined {
  // A store's carrier reaches the idle tail of its ladder only after the porter and haul rungs found
  // nothing in reach a store would take. A workshop's loiters by the door instead, unmarked.
  const idle = isBoundToStorageSink(world, ctx, carrier)
    ? world.tryGet(carrier, IdleStand)?.standing === true
    : !isWorkplaceOperator(world, ctx, workplace, jobType) &&
      !world.has(carrier, SupplyRun) &&
      !world.has(carrier, PickupClaim) &&
      !world.has(carrier, Carrying);
  if (!idle) return undefined;
  const sinks = StoreSinks.of(world, ctx);
  for (const [goodType, amount] of world.tryGet(workplace, Stockpile)?.amounts ?? []) {
    if (amount <= 0 || !isWorkplaceOutput(world, ctx, workplace, goodType)) continue;
    const takers = new Set(sinks.sinks(carriedGoodForm(world, ctx, carrier, goodType), false));
    takers.delete(workplace);
    const reach = storeReach(world, ctx, carrier, takers);
    if (reach !== 'inReach') return { kind: 'noOutputDestination', goodType, reason: NO_DESTINATION[reach] };
  }
  return { kind: 'nothingToCarry' };
}

/**
 * An idle builder's blockers, from its side's unfinished sites, walls and roads included: none at all,
 * or sites short of goods no own store or neutral pile in their reach holds and nobody brings, named
 * ascending. A side whose sites are short only of held goods leaves the cause to the builder's planner,
 * which the diagnosis does not re-run.
 */
function builderWorkStatus(world: World, ctx: SystemContext, builder: Entity): WorkStatus {
  const owner = ownerOf(world, builder);
  const short = new Set<number>();
  let sites = 0;
  let closed = 0;
  for (const site of world.query(UnderConstruction)) {
    if (!ownersCompatible(owner, ownerOf(world, site))) continue;
    sites++;
    if (ctx.terrain !== undefined && siteBehindZone(world, ctx, ctx.terrain, builder, site)) {
      closed++;
      continue;
    }
    const supply = constructionSupply(world, ctx, site);
    if (supply?.kind !== 'short') continue;
    for (const line of supply.shortfalls) {
      if (line.inbound === 0 && !line.held) short.add(line.goodType);
    }
  }
  if (sites === 0) return { kind: 'noConstructionSite' };
  if (closed === sites) return { kind: 'forbiddenZone' };
  if (short.size > 0) return { kind: 'constructionShort', goodTypes: [...short].sort((a, b) => a - b) };
  return { kind: 'unknown', reason: 'constructionSearch' };
}

/**
 * Where the side's sources of `goodType` ({@link GoodSources}) land it for `workplace`'s operator. A
 * producer's next unit lands on its own shelf, where the fetch finds it, so an empty farm next door still
 * supplies the mill.
 */
function* producedLandings(
  world: World,
  ctx: SystemContext,
  operator: Entity,
  workplace: Entity,
  goodType: number,
): Generator<Entity> {
  for (const source of GoodSources.of(world, ctx).sources(goodType, ownerOf(world, operator))) {
    const found = world.has(source, Settler)
      ? landingOf(world, ctx, source, workplace, goodType)
      : finishedWorkplace(world, source);
    if (found !== undefined) yield found;
  }
}

/**
 * Where `settler`'s work lands `goodType` for `workplace`, or undefined when it brings none there. A
 * gatherer of the good posted at a finished workplace forages it only when that workplace stocks it, as
 * its planner does, and banks it there, which counts when that is `workplace` or lends the good rather
 * than consuming it; one posted at a site still going up brings nothing. An unposted gatherer banks at its
 * flag, or stands for itself when it has none. A settler held off the good by its counters gathers none.
 * An operator's unit lands on its finished workplace's shelf when that type turns the good out.
 */
function landingOf(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  workplace: Entity,
  goodType: number,
): Entity | undefined {
  const jobType = personJobOf(world, ctx.content, settler);
  if (jobType === null) return undefined;
  const own = world.tryGet(settler, JobAssignment)?.workplace;
  const finished = own === undefined ? undefined : finishedWorkplace(world, own);
  if (jobGathersGood(ctx, jobType, goodType)) {
    if (!gatherGoodOpen(world, ctx, settler, jobType, goodType)) return undefined;
    if (own === undefined) return liveWorkFlag(world, settler)?.flag ?? settler;
    if (finished === undefined || !foragesFor(world, ctx, finished, goodType)) return undefined;
    return finished === workplace || mayFetchGoodFrom(world, ctx, finished, goodType) ? finished : undefined;
  }
  return finished !== undefined &&
    isWorkplaceOperator(world, ctx, finished, jobType) &&
    isWorkplaceOutput(world, ctx, finished, goodType)
    ? finished
    : undefined;
}

/** Whether a gatherer posted at `workplace` forages `goodType`: a workplace declaring no stock slots
 *  leaves its gatherers unfiltered. */
function foragesFor(world: World, ctx: SystemContext, workplace: Entity, goodType: number): boolean {
  const stored = workplaceStoredGoods(world, ctx, workplace);
  return stored === undefined || workplaceStocksGood(ctx, stored, goodType);
}

function finishedWorkplace(world: World, e: Entity): Entity | undefined {
  return world.isAlive(e) && world.has(e, Building) && !world.has(e, UnderConstruction) ? e : undefined;
}

interface PoolEntry {
  readonly good: number;
  readonly recipe: Recipe;
}

/** Whether `entity` hunts for a hunters' house with a body on its shelf or on its table. */
function dressesGame(world: World, ctx: SystemContext, entity: Entity): boolean {
  const house = hunterHouseOf(world, ctx, entity);
  return (
    house !== null &&
    (gameWaitsAt(world, ctx, house) || crafterBatchOf(world, ctx, house, entity) !== undefined)
  );
}

/** The batch production gives `entity` at `workplace`: its share among the operators on the door, or, away
 *  from it, the one it works on its return while no colleague holds it. */
function crafterBatchOf(world: World, ctx: SystemContext, workplace: Entity, entity: Entity) {
  const staffing = presentOperatorsInto(world, ctx, workplace, crewScratch);
  const seat = staffing.kind === 'staffed' ? staffing.operators.indexOf(entity) : -1;
  if (staffing.kind !== 'staffed' || seat < 0) return batchWorkedBy(world, ctx, workplace, entity, ctx.tick);
  const batch = productionAssignmentsInto(world, ctx, workplace, staffing.operators, batchScratch, ctx.tick)[
    seat
  ];
  return batch === undefined ? undefined : world.tryGet(workplace, Production)?.cycles[batch];
}

// The crew and assignment lists one status read uses and drops.
const crewScratch: StaffedScratch = { kind: 'staffed', operators: [] };
const batchScratch: number[] = [];

/** The operator's pool in the order its rotation walks it, starting at the cursor. */
function rotationOrder(
  world: World,
  operator: Entity,
  pool: readonly number[],
  recipes: ReadonlyMap<number, Recipe>,
): PoolEntry[] {
  const cursor = world.tryGet(operator, ProductionCounters)?.cursor ?? 0;
  const ordered: PoolEntry[] = [];
  for (let i = 0; i < pool.length; i++) {
    const good = pool[(cursor + i) % pool.length];
    const recipe = good === undefined ? undefined : recipes.get(good);
    if (good !== undefined && recipe !== undefined) ordered.push({ good, recipe });
  }
  return ordered;
}

function hasShelfRoom(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  worker: Entity,
  recipe: Recipe,
): boolean {
  return (
    operatorRecipeEnabled(world, ctx, workplace, worker, recipe) &&
    outputRoomForCycles(world, ctx, workplace, recipe) > 0
  );
}
