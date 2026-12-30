import {
  assistantMovesFlags,
  assistantPostsGraduatesEntity,
  assistantPractisesTrades,
  assistantUpgradesTools,
  Building,
  CurrentAtomic,
  ErectSignpostOrder,
  JobAssignment,
  PlayerOrder,
  Position,
  playerPlacementTribes,
  TrainingOrder,
  UnderConstruction,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { WORKFORCE_EVERY_DECISIONS } from '../../ai-shared/cadence.js';
import { homeBuildings, homeSettlers } from '../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import { greenestFirst, postingRank } from '../../ai-shared/workforce/experience.js';
import {
  builderJobOf,
  civilianCount,
  classifyWorkforce,
  isAllocatableMan,
  SpareForce,
} from '../../ai-shared/workforce/pool.js';
import type { SystemContext } from '../../context.js';
import { isUnwed } from '../../family/eligibility.js';
import { isHome } from '../../family/households.js';
import { scoutJobType } from '../../readviews/index.js';
import { atomicHoldsSettler } from '../../settlers/atomics/busy.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { type NavigationLimit, networkLimitAt } from '../../signposts/index.js';
import { seatBaseOf } from '../base.js';
import { type BuildOrder, lineStatuses, seatBuildOrder, seatTuning } from '../build-order/index.js';
import { seatNationPlay } from '../build-order/order/seat-order.js';
import {
  breadChainUnfinished,
  fishFeedsWomen,
  focusChainSite,
  hurriedKinds,
} from '../build-order/steps/food-first.js';
import { openingHomesStand } from '../build-order/steps/housing.js';
import { type ComputerProfile, computerProfileOf } from '../difficulty.js';
import { FOOD_GROWS_FROM_TICKS } from '../game-phase.js';
import type { ComputerModule } from '../index.js';
import {
  bothGates,
  knownResourceTest,
  limitResourceGate,
  reachableResourceGate,
  reachableResourceTest,
  workableResourceTest,
} from '../live-resources.js';
import { coinDrillPorters } from '../military/coin-drill.js';
import {
  boostErrandWaiting,
  lookoutsWanted,
  nextLivestockCatch,
  nextScoutChest,
  nextSignpostTarget,
  nextStaleZoneTarget,
  scoutHeldForBuilders,
  scoutingOpen,
} from '../scout/index.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { seatApprentices } from '../technology/apprentices.js';
import { Promotions } from '../technology/promotion.js';
import { Schooling } from '../technology/schooling.js';
import {
  allocateCollectors,
  allocateGenericCollectors,
  COLLECTED_GOOD_IDS,
  type CollectorGround,
  type CollectorPosting,
  clearingAim,
  clearingCollectors,
  collectorAnchors,
  emptiestFirst,
  farGroundExtras,
  GENERIC_COLLECTOR_TARGET,
  rowPosts,
  SHORTAGE_BUILDER_FLOOR,
  topUpCollectors,
  type WantedGood,
  wantedCollectorGoods,
  yieldedPosts,
} from './collectors/index.js';
import { tuneCraftCounters } from './craft.js';
import { demobilizeEarlySoldiers } from './demobilize.js';
import { allocateFishers, fishersWanted, fisherTarget, fishingPlan } from './fisher.js';
import { flagGround, type TakenFlagNodes, unsealedResourceTest } from './flag-spots.js';
import {
  FOCUS_BUILDERS,
  focusPriorityOrders,
  focusShortGoods,
  focusShortPosts,
  focusYieldPosts,
} from './focus-crew.js';
import { FOOD_FIRST_HUNTERS, foodHunters, foodRunsShort } from './food.js';
import { allocateFortBuilders } from './fort-builders.js';
import {
  calledGatherers,
  callsWorkers,
  claimArmyCore,
  claimArmyFloor,
  garrisonArms,
  trainGarrison,
  underAttack,
  upperReserve,
} from './garrison.js';
import { settlementGrantOrders } from './grants.js';
import { assignHaulingCarts } from './hauling-carts.js';
import { allocateHunters, huntingPlan } from './hunter.js';
import { marketDealOrders, releasedMerchants } from './market-deals.js';
import { parchmentOrders } from './parchments.js';
import { allocateRoadCrew, ROAD_CREW_EXTRA_BUILDERS } from './road-crew.js';
import {
  builderCap,
  coreBuilderFloor,
  type GatedSlotSources,
  releaseSurplusCarriers,
  releaseSurplusOperators,
  reserveBuilders,
  schoolForSites,
  seatBuilderCount,
  siteBuilderFloor,
  staffBuildings,
  staffGivenCraftsmen,
  stalledBuilderLimit,
} from './staffing.js';
import type { SeatStaffing } from './staffing-plan.js';
import { SeatSupply } from './supply.js';
import { buildStaffingTally } from './tally.js';
import { defendAgainstWildlife } from './wild-threats.js';

export { builderJobOf } from '../../ai-shared/workforce/pool.js';
export {
  CIVILIANS_PER_CLEARING_COLLECTOR,
  COLLECTOR_TARGET_BY_GOOD_ID,
  COLLECTOR_WORKSHOP_BY_GOOD_ID,
  DEFAULT_COLLECTOR_TARGET,
} from './collectors/index.js';
export {
  CRAFT_PLANS_BY_BUILDING_ID,
  NATURAL_ARMS_CRAFT_PLANS,
} from './craft-plans.js';
export { FLAG_MAX_DISTANCE_NODES, FLAG_MIN_DISTANCE_NODES } from './flag-spots.js';
export {
  BACKLOG_ROAD_CREW,
  ROAD_BACKLOG_RELEASE_SITES,
  ROAD_BACKLOG_SITES,
  ROAD_CREW,
  roadCrewTarget,
} from './road-crew.js';

export { BUILDERS_PER_OPEN_SITE, CORE_BUILDERS, STALLED_BUILDER_CAP } from './staffing.js';
export { LATE_GAME_CIVILIANS, SUPPLY_CARRIER_GOODS_BY_BUILDING_ID } from './staffing-plan.js';
export { STAFFING_BY_BUILDING_ID } from './staffing-rows.js';
export { SeatSupply, type SupplyLine, type SupplyLines, supplyLines } from './supply.js';

const NO_GOODS: ReadonlySet<number> = new Set();

/** Whether `w`'s good is one the construction sites draw on ({@link COLLECTED_GOOD_IDS}). */
function buildsSites(w: WantedGood): boolean {
  return COLLECTED_GOOD_IDS.includes(w.good.id);
}

/**
 * The CollectResources module - the seat's one workforce allocator: no other module ever claims a
 * settler. The returned array's order is the allocation priority: essentials first, then the army's first
 * soldiers, the clearing posts, the standing buildings' target crews and the reached gatherer posts, then the
 * rest of the army floor, the surplus tier and the generic posts, garrison sizing last, and every target is
 * recomputed from live state, so a transient conflict self-heals on the next decision.
 */
function runWorkforce(
  world: World,
  ctx: SystemContext,
  player: number,
  fullOrder: BuildOrder,
): readonly PlayerCommand[] {
  const profile = computerProfileOf(world, player);
  const order = seatBuildOrder(world, ctx, player, fullOrder, profile);
  const builderJob = builderJobOf(ctx);
  const base = seatBaseOf(world, ctx, player);
  if (base === null) return rebuildCrew(world, ctx, player, order, profile, builderJob);
  const owned = homeBuildings(world, ctx, player);
  const supply = SeatSupply.of(world, ctx, player, owned, order);
  const statuses = lineStatuses(world, ctx, player, owned, order);
  const apprentices = seatApprentices(world, ctx, player, order, statuses);
  const civilians = civilianCount(world, ctx, player);
  const clearing = clearingCollectors(world, player, civilians);
  // The open sites' builders come before every gatherer post past a good's row: while the seat has fewer,
  // the extra posts and the far-ground posts go back to the sites, as many as it lacks builders on a
  // profile of steady posts and all of them on another, and no shortage post takes a builder.
  // While a placement is stalled the reserve shrinks to the open sites' pairs, so the clearing posts get
  // the men the missing sites would have had.
  const reserveLimit = builderCap(profile, civilians, ctx.tick);
  const builderLimit = clearing > 0 ? stalledBuilderLimit(world, ctx, owned, reserveLimit) : reserveLimit;
  const builderFloor = siteBuilderFloor(world, ctx, owned, builderLimit);
  const builders = seatBuilderCount(world, ctx, player, builderJob);
  const shortOfBuilders = builders < builderFloor;
  // The clearing posts yield the men the open sites' builders lack, so a stalled placement never keeps
  // its gatherers while the sites already standing wait for hands (authored: observed on ciezka_wspolpraca
  // and smocza_kraina, seats with many open sites kept few builders while their clearing gatherers piled
  // wood).
  const clearingPosts = Math.max(0, clearing - Math.max(0, builderFloor - builders));
  // The focus site (`../build-order/steps/food-first.ts`) takes the reserve's builders ahead of every other
  // site, unless the seat is under attack; the gatherers of a good it waits on take one more post ahead of
  // the reserve.
  const focus = underAttack(world, player)
    ? null
    : focusChainSite(
        world,
        ctx,
        owned,
        hurriedKinds(world, ctx, player, profile),
        ctx.tick >= FOOD_GROWS_FROM_TICKS && foodRunsShort(world, ctx, player, owned),
      );
  const focusShort = focus === null ? NO_GOODS : focusShortGoods(world, ctx, focus, supply);
  const allWanted = focusShortPosts(
    wantedCollectorGoods(world, ctx, player, order, statuses, supply),
    focusShort,
  );
  const yieldsOne = shortOfBuilders && profile.steadyPosts;
  const givesAll = shortOfBuilders && !profile.steadyPosts;
  const baseNode = anchorNodeOf(world, base);
  const farGround =
    baseNode === null || givesAll
      ? 0
      : farGroundExtras(world, ctx, owned, baseNode, seatTuning(world, player).clearGroundPct);
  // A seat short of its core builders keeps no optional post: its standing generic posts, its free scout
  // and the gatherers of every good the sites do not build with go back to the pool the core claims from.
  const coreFloor = coreBuilderFloor(builderFloor);
  const shortHanded = builders < coreFloor;
  const genericBase = (shortHanded ? 0 : GENERIC_COLLECTOR_TARGET) + clearingPosts;
  let genericTarget = genericBase + farGround;
  const classify = (posts: readonly WantedGood[]) =>
    classifyWorkforce(world, ctx, player, shortHanded ? posts.filter(buildsSites) : posts, genericTarget);
  let wanted = givesAll ? rowPosts(allWanted) : allWanted;
  let classified = classify(wanted);
  if (yieldsOne) {
    // The far-ground gatherers go back ahead of the ones held to a good.
    const lacking = builderFloor - builders;
    const extras = Math.max(0, classified.genericCollectors.length - genericBase);
    genericTarget = genericBase + Math.max(0, extras - lacking);
    wanted = yieldedPosts(allWanted, classified.collectorsByGood, apprentices, Math.max(0, lacking - extras));
    classified = classify(wanted);
  }
  // While the focus site rises, gatherers of the goods it does not wait on yield the men its
  // FOCUS_BUILDERS lack beyond the pool.
  const focusFloor = focus === null ? 0 : Math.min(FOCUS_BUILDERS, builderLimit);
  const spareMen = classified.pool.filter((e) => !apprentices.has(e)).length;
  if (spareMen < focusFloor) {
    wanted = focusYieldPosts(
      wanted,
      classified.collectorsByGood,
      focusShort,
      apprentices,
      focusFloor - spareMen,
    );
    classified = classify(wanted);
  }
  const { collectorsByGood, genericCollectors, fishers, roadsters } = classified;
  if (profile.steadyPosts) wanted = emptiestFirst(wanted, collectorsByGood);
  const freedScouts = shortHanded ? classified.scouts.filter((e) => scoutFree(world, e)) : [];
  const scouts =
    freedScouts.length === 0 ? classified.scouts : classified.scouts.filter((e) => !freedScouts.includes(e));
  const pool = freedScouts.length === 0 ? classified.pool : [...classified.pool, ...freedScouts];
  // An apprentice stays on the work earning his discovery, so no post takes him off it.
  const unschooled = apprentices.size === 0 ? pool : pool.filter((e) => !apprentices.has(e));
  // The wildlife answer comes first: the men it sends at an animal are off every other post.
  const wild = defendAgainstWildlife(world, ctx, player, unschooled);
  const spares = wild.held.size === 0 ? unschooled : unschooled.filter((e) => !wild.held.has(e));
  // Whoever ranks a post alike is taken greenest first, so the men passing from post to post are the ones
  // who have the least to lose by it.
  const force = new SpareForce(greenestFirst(world, ctx, spares));
  const tally = buildStaffingTally(world, ctx, player, owned);
  const taken: TakenFlagNodes = new Set();
  const gated: GatedSlotSources = {
    promotions: new Promotions(world, ctx, player, apprentices),
    schooling: new Schooling(world, ctx, player, owned),
  };
  const seat: SeatStaffing = {
    player,
    owned,
    supply,
    profile,
    apprentices,
    breadChainOpen: breadChainUnfinished(world, ctx, owned),
    drillPorters: coinDrillPorters(world, ctx, player),
  };
  const fortBuilders = allocateFortBuilders(world, ctx, player, force, builderJob);
  const given = staffGivenCraftsmen(world, ctx, seat, force, tally);
  const ground = collectorGround(world, ctx, player, seat.owned, baseNode);
  const fishing = fishingPlan(
    world,
    ctx,
    player,
    ground?.flags ?? null,
    fishers,
    fisherTarget(world, ctx, player, openingHomesStand(world, ctx, player, order, owned), profile.fisherCap),
  );
  const foodHandsFirst = seatNationPlay(world, ctx, player)?.foodHandsFirst === true;
  const fishes = fishersWanted(fishing);
  const hunting = huntingPlan(
    world,
    ctx,
    player,
    base,
    foodHandsFirst && !fishes ? FOOD_FIRST_HUNTERS : 1,
    (held) => (foodHandsFirst ? 0 : foodHunters(world, ctx, player, owned, supply, tally, held, fishes)),
    apprentices,
  );
  const posting: CollectorPosting | null =
    ground === null
      ? null
      : {
          world,
          ctx,
          player,
          ground,
          wanted,
          collectorsByGood,
          genericCollectors,
          force,
          taken,
          builderJob,
          apprentices,
        };
  const generic = (): PlayerCommand[] => {
    if (posting === null) return [];
    const aim = clearing > 0 ? clearingAim(world, ctx, player, order, posting.ground.baseNode) : undefined;
    return allocateGenericCollectors(posting, genericTarget, aim);
  };
  const firstPosts = (posts: (w: WantedGood) => boolean): PlayerCommand[] =>
    posting === null
      ? []
      : allocateCollectors(posting, Math.max(SHORTAGE_BUILDER_FLOOR, builderFloor), posts);
  // The focus site's short goods, then its builders, come ahead of the other posts.
  const shortPosts = focusShort.size === 0 ? [] : firstPosts((w) => focusShort.has(w.good.typeId));
  const focusCore = reserveBuilders(world, force, builderJob, focusFloor, ctx);
  const sitePosts = [...shortPosts, ...firstPosts((w) => buildsSites(w) && !focusShort.has(w.good.typeId))];
  const firstFood = [
    ...staffBuildings(world, ctx, seat, force, tally, 'food', gated),
    ...allocateHunters(world, ctx, player, hunting, force, builderJob, tally, 'first'),
    ...allocateFishers(world, ctx, fishing, force, builderJob, taken, 'first'),
  ];
  const released = [
    ...releaseSurplusCarriers(world, ctx, seat, tally, builderJob),
    ...releaseSurplusOperators(world, ctx, seat, tally, builderJob),
  ];
  // The core builders come after the posts of the goods the sites draw on and the food (each food chain
  // workshop's first hand, the hunters and the fishers), and before the
  // other goods' posts, the standing buildings' first hands and the scout: on a seat of few men the ore
  // posts and the workshops otherwise took every man and left five sites without a builder for half an
  // hour (authored, observed on battle_for_the_four_hills_multiplayer).
  const core = reserveBuilders(world, force, builderJob, coreFloor - focusCore.reserved.length, ctx);
  const posted = [
    ...sitePosts,
    ...firstFood,
    ...released,
    ...firstPosts((w) => !buildsSites(w)),
    ...staffBuildings(world, ctx, seat, force, tally, 'min', gated),
    ...schoolForSites(world, ctx, seat, force, tally, gated.schooling),
  ];
  const scouting = allocateScout(world, ctx, player, order, scouts, force, builderJob);
  // The road crew comes ahead of the builder reserve, so a seat with road sites always has its roadsters.
  const roadCrew = allocateRoadCrew(world, ctx, player, roadsters, force, builderJob);
  // Construction never starves. The road crew is part of the reserve but for its extra builders, who come
  // on top of it. The army floor may reclaim the reserve past its core (`garrison.ts`), so its fresh men's
  // commands wait.
  const roadExtra = Math.min(roadCrew.crew, ROAD_CREW_EXTRA_BUILDERS);
  const reserveCap = Math.max(0, builderLimit + roadExtra - roadCrew.crew);
  const claimed = focusCore.reserved.length + core.reserved.length;
  const rest = reserveBuilders(world, force, builderJob, reserveCap - claimed, ctx);
  const reserve = {
    commands: [...focusCore.commands, ...core.commands, ...rest.commands],
    reserved: [...focusCore.reserved, ...core.reserved, ...rest.reserved],
  };
  // While the seat's catch feeds its women, a workshop's focus site is not marked, so the builders keep
  // the further homes and the other sites too.
  const focusCrew =
    focus === null
      ? []
      : focusPriorityOrders(
          world,
          owned,
          focus,
          !isHome(world, ctx, focus) && fishFeedsWomen(world, ctx, player),
        );
  const arms = garrisonArms(world, ctx, player, profile);
  const callsHands = callsWorkers(world, ctx, player, profile);
  const gatherers = callsHands
    ? calledGatherers(world, ctx, player, collectorsByGood, supply, apprentices)
    : [];
  // While it calls workers the first soldiers come out of the reserve past its core, whatever the open sites need.
  const armyCore = claimArmyCore(world, ctx, player, force, arms, profile, civilians, {
    men: upperReserve(reserve.reserved, reserveCap, callsHands ? 0 : builderFloor),
    builderJob,
    gatherers: militaryOrdersOf(world, player).callUpPct === null ? [] : gatherers,
  });
  // The standing buildings' target crews and the gatherers the reached entries count come before the rest of
  // the army floor (authored): both are bounded by what stands, so a seat staffs every building it raised
  // and still leaves the rest to the army. The floor outranks the surplus tier and the generic posts, which
  // could absorb every man.
  const targets = [
    // A stalled placement blocks the whole build order, so clearing its ground outranks every top-up.
    ...(clearing > 0 ? generic() : []),
    ...staffBuildings(world, ctx, seat, force, tally, 'target', gated),
    ...(posting === null ? [] : topUpCollectors(posting)),
  ];
  const armyFloor = claimArmyFloor(
    world,
    ctx,
    player,
    force,
    arms,
    profile,
    {
      men: upperReserve(reserve.reserved, reserveCap, builderFloor).filter((e) => !armyCore.men.includes(e)),
      builderJob,
      gatherers: gatherers.filter((e) => !armyCore.men.includes(e)),
    },
    armyCore,
  );
  const soldiers = [...armyCore.men, ...armyFloor.men];
  const drafted = new Set(soldiers);
  const undrafted = (c: PlayerCommand): boolean => !('entity' in c && drafted.has(c.entity));
  return [
    ...flagFollowSwitch(world, player),
    ...toolUpgradeSwitch(world, player),
    ...graduateSwitch(world, player),
    ...practiceSwitch(world, ctx, player),
    ...settlementGrantOrders(world, ctx, player),
    ...parchmentOrders(world, ctx, player),
    ...wild.commands,
    ...fortBuilders,
    ...given,
    ...posted.filter(undrafted),
    ...scouting,
    ...roadCrew.commands,
    ...reserve.commands.filter(undrafted),
    ...focusCrew,
    ...targets,
    ...armyCore.commands,
    ...armyFloor.commands,
    ...allocateFishers(world, ctx, fishing, force, builderJob, taken, 'topUp'),
    ...allocateHunters(world, ctx, player, hunting, force, builderJob, tally, 'surplus'),
    ...staffBuildings(world, ctx, seat, force, tally, 'surplus', gated),
    ...(clearing > 0 ? [] : generic()),
    ...trainGarrison(world, ctx, player, force, soldiers, arms, profile),
    ...tuneCraftCounters(world, ctx, player, supply, profile, apprentices),
    ...gated.schooling.teachMethods(),
    ...marketDealOrders(world, ctx, seat),
    ...releasedMerchants(world, ctx, player, builderJob),
    ...assignHaulingCarts(world, ctx, player),
  ];
}

/** The command turning the seat's "gatherers move their flags" switch on, until it is: the seat's worked-out
 *  flags move by the same assistant feature a player switches on. */
function flagFollowSwitch(world: World, player: number): PlayerCommand[] {
  return assistantMovesFlags(world, player) ? [] : [{ kind: 'setAssistantMoveFlags', player, enabled: true }];
}

/** The command turning the seat's "upgrade to better tools" switch on, until it is: its iron tools replace
 *  the wooden ones its workers already hold, as for a player who switches it on. */
function toolUpgradeSwitch(world: World, player: number): PlayerCommand[] {
  return assistantUpgradesTools(world, player)
    ? []
    : [{ kind: 'setAssistantUpgradeTools', player, enabled: true }];
}

/** The command turning the seat's "send graduates to work" switch on, until it is: a man leaving school goes
 *  straight to an open slot of the trade he learned. Left to the next decision, the posts allocated ahead of
 *  the workshops' were seen to take him back within seconds, and the slot sent another man to school. */
function graduateSwitch(world: World, player: number): PlayerCommand[] {
  return assistantPostsGraduatesEntity(world, player) !== null
    ? []
    : [{ kind: 'setAssistantPostGraduates', player, enabled: true }];
}

/** The command turning the seat's "send workers to practise" switch on, until it is, for a seat whose
 *  nation has a practice house. */
function practiceSwitch(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  if (assistantPractisesTrades(world, player)) return [];
  const index = contentIndex(ctx.content);
  const practises = (playerPlacementTribes(world, player) ?? []).some(
    (tribe) => (index.tribes.get(tribe)?.practiceHouses.length ?? 0) > 0,
  );
  return practises ? [{ kind: 'setAssistantPractice', player, enabled: true }] : [];
}

/** The decision's {@link CollectorGround}, or null on a mapless sim or a base with no node. A resource
 *  counts as workable only on the base's own walkable component, where the seat's men stand, with its
 *  work cell inside the seat's signpost reach, where its gatherer may walk, and not sealed in a pocket
 *  of buildings, resources or landscape that walk never enters. */
function collectorGround(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  baseNode: HalfCellNode | null,
): CollectorGround | null {
  if (ctx.terrain === undefined || baseNode === null) return null;
  const terrain = ctx.terrain;
  const flags = flagGround(
    world,
    ctx,
    terrain,
    networkLimitAt(world, terrain, player, baseNode.hx, baseNode.hy),
    'aimed',
  );
  const reachable = reachableResourceTest(
    world,
    ctx,
    terrain,
    baseNode,
    workableResourceTest(world, ctx, terrain),
  );
  const unsealed = unsealedResourceTest(world, ctx, flags, baseNode);
  const { limit } = flags;
  const origin = terrain.nodeAtClamped(baseNode.hx, baseNode.hy);
  const maxWorkOffset = contentIndex(ctx.content).maxResourceWorkOffset;
  const verdicts = workableVerdictsOf(world);
  const epoch = verdicts.open();
  const judge =
    limit === null
      ? (e: Entity): boolean => reachable(e) && unsealed(e)
      : (e: Entity): boolean =>
          mayWorkInside(world, terrain, limit, e, maxWorkOffset) &&
          reachable(e) &&
          limit.allowsNode(interactionCell(world, ctx, terrain, e, origin)) &&
          unsealed(e);
  // Every test reads state the decision cannot change, so each resource is judged once per decision.
  const judged = (e: Entity): boolean => verdicts.judged(e, epoch, judge);
  const known = knownResourceTest(world, ctx, player);
  const workable = known === null ? judged : (e: Entity): boolean => known(e) && judged(e);
  const gate = bothGates(
    limitResourceGate(ctx, terrain, limit),
    reachableResourceGate(ctx, terrain, baseNode),
  );
  return { anchors: collectorAnchors(world, ctx, owned, baseNode), baseNode, flags, workable, known, gate };
}

/** False only when `limit` provably refuses `e`'s work cell: a resource's work cell lies at most
 *  `maxWorkOffset` Manhattan nodes from its anchor, so an anchor with nothing allowed that near has none
 *  inside. A building's door can lie farther out, and is judged by the full test. */
function mayWorkInside(
  world: World,
  terrain: TerrainGraph,
  limit: NavigationLimit,
  e: Entity,
  maxWorkOffset: number,
): boolean {
  if (limit.mayAllowNear === undefined || world.has(e, Building)) return true;
  const p = world.tryGet(e, Position);
  if (p === undefined) return true;
  const hx = nodeHxOfPosition(p.x, p.y);
  const hy = nodeHyOfPosition(p.x, p.y);
  return !terrain.inBounds(hx, hy) || limit.mayAllowNear(hx, hy, maxWorkOffset);
}

/** Verdicts per entity id, each valid only for the decision that stamped it: `stamps[e]` is that
 *  decision's epoch shifted left by one, plus the verdict. Derived read-state, never hashed. */
class DecisionVerdicts {
  private stamps = new Float64Array(0);
  private epochs = 0;

  /** A fresh epoch: no stamp of an earlier one matches it. */
  open(): number {
    return ++this.epochs;
  }

  judged(e: Entity, epoch: number, judge: (e: Entity) => boolean): boolean {
    if (e >= this.stamps.length) {
      const next = new Float64Array(Math.max(e + 1, this.stamps.length * 2));
      next.set(this.stamps);
      this.stamps = next;
    }
    const stamp = this.stamps[e] as number;
    const base = epoch * 2;
    if (stamp === base || stamp === base + 1) return stamp === base + 1;
    const verdict = judge(e);
    this.stamps[e] = base + (verdict ? 1 : 0);
    return verdict;
  }
}

/** Per world, so two simulations in one process never read each other's stamps. */
const workableVerdicts = new WeakMap<World, DecisionVerdicts>();

function workableVerdictsOf(world: World): DecisionVerdicts {
  let verdicts = workableVerdicts.get(world);
  if (verdicts === undefined) {
    verdicts = new DecisionVerdicts();
    workableVerdicts.set(world, verdicts);
  }
  return verdicts;
}

/**
 * What a baseless seat runs instead of the ladder: the builder reserve, then minimum staffing. The
 * based ladder's order is inverted here because this allocator is the only thing that turns a man into
 * a builder, so covering a vacancy first could leave a one-man seat with nobody to raise the site that
 * gives it a base back.
 */
function rebuildCrew(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  profile: ComputerProfile,
  builderJob: number | null,
): readonly PlayerCommand[] {
  const owned = homeBuildings(world, ctx, player);
  if (!owned.some((e) => world.has(e, UnderConstruction))) return [];
  const force = new SpareForce(rebuildHands(world, ctx, player));
  const supply = SeatSupply.of(world, ctx, player, owned, order);
  const seat: SeatStaffing = { player, owned, supply, profile };
  return [
    ...reserveBuilders(world, force, builderJob, profile.builders.opening, ctx).commands,
    ...staffBuildings(world, ctx, seat, force, buildStaffingTally(world, ctx, player, owned), 'min', {
      promotions: new Promotions(world, ctx, player, new Set()),
      schooling: new Schooling(world, ctx, player, owned),
    }),
  ];
}

/**
 * Every man a baseless seat may put on that site, spare first: beyond the pool it takes scouts, generic
 * gatherers, flag fishers, and men standing at a post, whose job binding and work flag `setJob` drops.
 * Without those groups a seat whose few survivors were all classified or employed mints no builder and never regains
 * a base.
 */
function rebuildHands(world: World, ctx: SystemContext, player: number): Entity[] {
  const { pool, genericCollectors, fishers, scouts } = classifyWorkforce(world, ctx, player, []);
  const posted = homeSettlers(world, ctx, player).filter(
    (e) => world.has(e, JobAssignment) && !atomicHoldsSettler(world, e),
  );
  return [...pool, ...scouts, ...genericCollectors, ...fishers, ...posted].filter((e) =>
    isAllocatableMan(world, ctx, e),
  );
}

/** The scout hire and retire: one scout exists while any of his duties has work (`scout/index.ts`), and beside
 *  him the lookouts a large seat posts ({@link lookoutsWanted}), a man a decision; an
 *  idle one turns back into a builder, as does every free one while the seat holds its scout
 *  ({@link scoutHeldForBuilders}), and one mid-action is left alone because `setJob` cancels the running
 *  atomic. Only an unwed man is hired, not one walking to his wedding either (authored: a scout is away on a mission and his wife would
 *  wait forever). The hire ignores the seat's `guideBuild` toggle, which gates only the module that
 *  orders him, so a seat with GuideBuild off still pays for a scout. */
function allocateScout(
  world: World,
  ctx: SystemContext,
  player: number,
  order: BuildOrder,
  scouts: readonly Entity[],
  force: SpareForce,
  builderJob: number | null,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const scoutJob = scoutJobType(ctx.content);
  const unwed = (e: Entity): boolean => isUnwed(world, e);
  // Asked only when the answer decides a hire or an idle scout's keep: a busy scout keeps his job either
  // way, and a satisfied lattice has to scan every ring to answer null. The duties probe cheapest first,
  // whatever their rank, so the herd scan and the stale zones short-circuit the lattice.
  let scoutWork: boolean | undefined;
  const hasScoutWork = (): boolean => {
    scoutWork ??=
      nextLivestockCatch(world, ctx, player) !== null ||
      boostErrandWaiting(world, ctx, player) !== null ||
      nextScoutChest(world, ctx, player) !== null ||
      (scoutingOpen(world, ctx, player) && nextStaleZoneTarget(world, ctx, player, order) !== null) ||
      nextSignpostTarget(world, ctx, player, order) !== null;
    return scoutWork;
  };
  // A seat of few start men holds its scout as a builder for the first game minutes (owner ruling).
  const held = scoutHeldForBuilders(world, ctx, player);
  const lookouts = scoutingOpen(world, ctx, player) ? lookoutsWanted(world, ctx, player, scouts) : 0;
  const short = scouts.length === 0 || scouts.length < 1 + lookouts;
  if (scoutJob !== null && !held && short && force.any(unwed) && (lookouts > 0 || hasScoutWork())) {
    const spare = force.take(unwed, postingRank(world, ctx, scoutJob));
    if (spare !== null) commands.push({ kind: 'setJob', entity: spare, jobType: scoutJob });
  }
  for (const [i, scout] of scouts.entries()) {
    if (!scoutFree(world, scout) || builderJob === null) continue;
    if (i > 0 && i <= lookouts) continue;
    if (i === 0 && scoutJob !== null && !held && (lookouts > 0 || hasScoutWork())) continue; // the working scout - keep
    commands.push({ kind: 'setJob', entity: scout, jobType: builderJob });
  }
  return commands;
}

/** Whether a scout may change trade: not mid-action, which `setJob` would cancel, on no order and at no course. */
function scoutFree(world: World, scout: Entity): boolean {
  return !(
    world.has(scout, CurrentAtomic) ||
    world.has(scout, ErectSignpostOrder) ||
    world.has(scout, PlayerOrder) ||
    world.has(scout, TrainingOrder)
  );
}

export function workforceModule(order: BuildOrder): ComputerModule {
  return {
    id: 'collectResources',
    run: (world, ctx, player) => [
      ...demobilizeEarlySoldiers(world, ctx, player, builderJobOf(ctx)),
      ...runWorkforce(world, ctx, player, order),
    ],
    everyDecisions: WORKFORCE_EVERY_DECISIONS,
  };
}
