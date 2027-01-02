import type { ContentSet, EquipCategory, EquipClass } from '@open-northland/data';
import {
  AnimalForm,
  type AssistantGrantGroup,
  AssistantGrants,
  AssistantPairGrants,
  AssistantRecruit,
  assistantExperienceLimit,
  assistantUpgradesTools,
  assistantWithheldGoods,
  Carrying,
  Equipment,
  type EquipmentData,
  type EquipmentSlot,
  EquipOrder,
  equipSlotValue,
  ownerOf,
  PAIR_GRANT_UNITS,
  PickupClaim,
  Position,
  playerGoodList,
  Rider,
  Settler,
  SiteAssignment,
  unitsAt,
  unitsCarried,
} from '../../../components/index.js';
import { CIVILIST_JOB } from '../../../core/content-index/jobs.js';
import { contentIndex } from '../../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import { includesSortedId, insertSortedById, removeSortedById } from '../../../core/sorted-id.js';
import type { ChangeFeed, Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import type { SpatialGate } from '../../../nav/node-circle.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { mayTakeThrow } from '../../conflict/thrown.js';
import { doorstepOf, towerPostFor } from '../../conflict/tower-post.js';
import type { SystemContext } from '../../context.js';
import { holdsSiteClaim, isSoloSite } from '../../economy/site-claim.js';
import { isMeleeDraught } from '../../equipment/battle-draught.js';
import { mayShootGreekFire } from '../../equipment/fire-shooter.js';
import { isWornAtMost, packingPlaceIn } from '../../equipment/index.js';
import { isMeleeFighter } from '../../equipment/melee-fighter.js';
import { hasWeaponLine } from '../../equipment/weapon-line.js';
import { assistantZone, outsideZone } from '../../forbidden-zone/index.js';
import { isTravelling } from '../../movement/nav-state.js';
import { settlerUnderExperienceLimit } from '../../progression/raise-limit.js';
import {
  heldJobOf,
  isFighter,
  isFighterJob,
  isPriestJob,
  isScoutJob,
  isSoldier,
  isSoldierJob,
  mayChangeEquipment,
  sourceFormsOf,
} from '../../readviews/index.js';
import { goodsSearchGate } from '../../signposts/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import { anotherSystemOwns } from '../action-owner.js';
import { equipFetchesHeld } from '../drives/equip-fetches.js';
import {
  ANY_UNITS,
  FetchableStock,
  nearestStoreHoldingWithin,
  type StoreLends,
  storeLendVerdicts,
} from '../targets/index.js';
import { unreachableGoalVeto } from '../unreachable-goals.js';
import { DraughtTurns } from './draught-turns.js';
import { wakeIdle } from './idle-replan.js';
import type { PlannerPass } from './pass.js';

// The assistant's auto-equip pass sends settlers with a matching free slot to fetch a player's granted
// goods. The manual states the intent ("you want to have shoes given out to all civilians - if there are
// shoes available in your village"), which the dispatch matches against the player's store stock, and the
// extras window ships per-good hoard commands (decoded `miscwindow` 503-509). Original behavior: each of
// the original's grant switches (shoes, wooden tools, iron tools and mead for civilians; shoes and mead for
// soldiers) sends at most six random takers every thirty seconds, whatever their stance, and passes over a
// man it sent for that good in the last three minutes. Potions, amulets and a soldier's food are this
// project's additions, as is handing one man two units of the food he packs as provisions.
// Departure: this pass visits every settler on a short stride and brakes on the stock alone, so every unit
// in store has at most one fetcher after it and a village is dressed in one round of errands.
// Project addition: with the player's upgrade switch on, a worker whose tool is weaker than a granted one
// swaps it at the store and stows the old one there, a nearly spent one lost by the take-off rule.

/** One settler's grant consideration beat, staggered by entity id, so the per-tick scan costs
 *  `settlers / period` and a freshly-freed slot is re-dressed within seconds. Approximation, shared
 *  with the recruit-arming pass. */
export const ASSISTANT_SCAN_PERIOD_TICKS = 2 * TICKS_PER_SECOND;

/** A tool upgrade is weighed on every Nth beat visit only, so a worker with an empty slot, weighed on each,
 *  usually takes a new unit first, and a tool past half its uses before a fresher one. Approximation: a
 *  head start, not a guarantee. */
const UPGRADE_VISIT_STRIDE_WORN = 2;
const UPGRADE_VISIT_STRIDE_FRESH = 5;
/** "Worn" for the stride: more than `1/divisor` of the tool's rated uses spent. */
const UPGRADE_WORN_DIVISOR = 2;

/**
 * Whether the assistant hands `jobType` a tool. Authored: a working trade takes one, a fighter sheds it
 * on enlisting, and the scout, the priest and the civilian are passed over so scarce tools go to the trades
 * that work with them, a civilian never operating a workplace. It binds only the assistant; the player may
 * still equip a scout by hand.
 */
export function toolHelpsJob(content: ContentSet, jobType: number): boolean {
  return (
    !isFighterJob(content, jobType) &&
    !isScoutJob(content, jobType) &&
    !isPriestJob(content, jobType) &&
    jobType !== CIVILIST_JOB
  );
}

/**
 * Whether the assistant hands `jobType` a good that raises experience (the parchment). Authored: a fighter,
 * who learns in fights, a man without a trade, who takes it into his first one, and a worker who
 * {@link learnsAtWork}. One past the player's experience limit stops taking it
 * ({@link settlerUnderExperienceLimit}). The player may still hand one to anyone.
 */
export function experienceRaiseHelpsJob(content: ContentSet, jobType: number): boolean {
  return isFighterJob(content, jobType) || jobType === CIVILIST_JOB || learnsAtWork(content, jobType);
}

/** Whether the assistant spends experience raises on the worker `jobType`: any that trains a general track.
 *  Owner's ruling: every trade but the scout's. */
export function learnsAtWork(content: ContentSet, jobType: number): boolean {
  return (
    !isFighterJob(content, jobType) &&
    !isScoutJob(content, jobType) &&
    jobType !== CIVILIST_JOB &&
    trainedJobsOf(content).has(jobType)
  );
}

/** The jobs with a general experience track, per content set. */
const trainedJobs = new WeakMap<ContentSet, ReadonlySet<number>>();

function trainedJobsOf(content: ContentSet): ReadonlySet<number> {
  let jobs = trainedJobs.get(content);
  if (jobs === undefined) {
    jobs = new Set(content.jobExperience.filter((t) => t.goodTypes.length === 0).map((t) => t.jobType));
    trainedJobs.set(content, jobs);
  }
  return jobs;
}

/** The group a man of `jobType` takes the assistant's carried grants as: a fighter, a man without a
 *  trade, or a man with one. */
export function assistantGrantGroupOf(content: ContentSet, jobType: number | null): AssistantGrantGroup {
  if (isFighterJob(content, jobType)) return 'soldiers';
  return jobType === null || jobType === CIVILIST_JOB ? 'civilians' : 'workers';
}

/** One granted good, its slot group pre-resolved from content. */
interface GrantSpec {
  readonly goodType: number;
  /** The goods a store may lend for it ({@link sourceFormsOf}): food also as the bread and meat that become
   *  it, which a bakery and an animal farm keep under their own names. */
  readonly sources: readonly number[];
  readonly category: EquipCategory;
  /** The tool rank ({@link toolRankOf}) a held tool must stay below to be upgraded to this good. */
  readonly toolRank: number;
  /** The units of a misc good a man is handed: two of one his player grants in pairs, else one. */
  readonly units: number;
  /** The misc goods whose presence in a row already satisfies the grant besides the good itself: the drinks
   *  that do all it does, so a man with a small healing potion is not sent for the big one, and for a drink
   *  that only eases hunger and fatigue a good that holds those bars still. */
  readonly equivalents?: ReadonlySet<number>;
  /** Whether a tower's garrison is sent for it: mead, the draught that only slows hunger and fatigue,
   *  spices, which season the meals it eats there, and burning shots, one man of a tower at a time
   *  ({@link keepsPost}). A garrison eats from its tower, so it comes down for no food. */
  readonly leavesPost: boolean;
  /** A good kept to soldiers, which no other man is sent for. */
  readonly soldierOnly: boolean;
  /** A hand-to-hand draught ({@link isMeleeDraught}), which goes only to a {@link isMeleeFighter}. */
  readonly melee: boolean;
  /** Burning shots, which go only to one armed at range ({@link mayShootGreekFire}). */
  readonly burns: boolean;
  /** A good with a weapon line ({@link hasWeaponLine}): fighters alone take it, in the turn of their
   *  weapon. */
  readonly lined: boolean;
  /** A thrown good, which only {@link mayTakeThrow} soldiers are handed. */
  readonly thrown: boolean;
  /** A company draught: no fighter is sent for it, as a fighter's company bar does not fall. */
  readonly forCompany: boolean;
  /** A good that raises experience, which only {@link experienceRaiseHelpsJob} jobs are handed. */
  readonly raisesExperience: boolean;
}

/** Whether `player` holds more than `units` of `spec`'s sources together that it may give up. */
function stockExceeds(stock: FetchableStock, player: number, spec: GrantSpec, units: number): boolean {
  let held = 0;
  for (let i = 0; i < spec.sources.length; i++) {
    held += stock.lendableUnits(player, spec.sources[i] as number);
  }
  return held > units;
}

/** Whether `e` is one the good `spec` with a weapon line is handed to, his weapon's place aside. */
function bearsLined(world: World, ctx: SystemContext, spec: GrantSpec, e: Entity): boolean {
  if (spec.thrown) return mayTakeThrow(world, ctx, e);
  if (spec.melee) return isMeleeFighter(world, ctx, e);
  return spec.burns ? mayShootGreekFire(world, ctx, e) : isFighter(world, ctx.content, e);
}

/** Whether fighter `e` still awaits a unit of the lined good `spec` lying at `source`: one he may take
 *  and has room for, with no errand out for it, no post or vehicle that keeps him from fetching it, and
 *  `source` within his goods search, so a fighter abroad holds no unit back at home. */
function awaitsLined(world: World, ctx: SystemContext, spec: GrantSpec, e: Entity, source: NodeId): boolean {
  if (!mayChangeEquipment(world, e) || !bearsLined(world, ctx, spec, e)) return false;
  const soldier = isSoldier(world, ctx.content, e);
  if (spec.soldierOnly && !soldier) return false;
  if (freeSlotFor(ctx.content, world.tryGet(e, Equipment), spec, soldier) === null) return false;
  if (world.tryGet(e, EquipOrder)?.goodType === spec.goodType || world.has(e, Rider)) return false;
  if (keepsPost(world, spec, towerPostFor(world, ctx, e))) return false;
  if (ctx.terrain === undefined) return true;
  const here = nodeUnder(world, ctx.terrain, e);
  if (here === null) return false;
  const zone = assistantZone(world, ctx.content, ctx.terrain, e);
  if (zone !== null && !zone.mayWalk(here, source)) return false;
  return goodsSearchGate(world, ctx.content, ctx.terrain, ownerOf(world, e), here).allowsNode(source);
}

/** Whether a man of the tower `post` stays on it rather than fetch `spec`; false for one with no post. The
 *  towers' burning shots are fetched one man at a time, so no wall falls silent for them. Owner's ruling. */
function keepsPost(world: World, spec: GrantSpec, post: Entity | null): boolean {
  if (post === null) return false;
  if (!spec.leavesPost) return true;
  return spec.burns && assignedWorkers(world, post).some((mate) => world.has(mate, EquipOrder));
}

/** The node `e` stands on; null for one off the map or a world without one. */
function nodeUnder(world: World, terrain: TerrainGraph | undefined, e: Entity): NodeId | null {
  const p = world.tryGet(e, Position);
  if (p === undefined || terrain === undefined) return null;
  return terrain.nodeAtClamped(nodeHxOfPosition(p.x, p.y), nodeHyOfPosition(p.x, p.y));
}

export function dispatchAssistantGrants(pass: PlannerPass): void {
  const { world, ctx } = pass;
  const grants = collectGrantSpecs(world, ctx);
  if (grants.size === 0) return; // no player granted anything: the pass costs one empty query
  const stampedHere = new PlayerGoodCounts();
  const stock = FetchableStock.of(world, ctx);
  const reads = new GrantPassReads(pass, stock);

  // Indexed loops: on this every-tick pass a for-of costs an iterator result per step.
  const due = dueThisBeat(world, ctx.tick);
  for (let d = 0; d < due.length; d++) {
    const e = due[d] as Entity;
    if (!world.has(e, Position)) continue; // the pass plans positioned settlers only
    if (world.has(e, AnimalForm)) continue; // a person in animal form takes no grant
    const owner = ownerOf(world, e);
    if (owner === undefined) continue;
    const granted = grants.get(owner);
    if (granted === undefined) continue;
    const covered = reads.coverable(owner, granted);
    if (covered.length === 0) continue;
    if (world.has(e, EquipOrder) || anotherSystemOwns(world, e)) continue;
    // A booked recruit still owed his weapon waits for the arming pass: a grant errand first would hold
    // the equip order his weapon fetch needs, and he would fight bare-handed while out for mead.
    if (awaitsRecruitWeapon(world, e)) continue;
    if (!mayChangeEquipment(world, e)) continue; // a woman, a child and a hero take no gear
    // A monster takes the grants of the job its species is played as.
    const jobType = heldJobOf(world, ctx.content, e);
    if (jobType === null) continue; // the ladder never plans a jobless settler
    // A settler on the way to a pickup keeps the unit it claimed. A loaded one is dispatched: the equip
    // rung yields to its delivery and sends it for the gear once its hands are free, which is the only
    // moment a busy porter is ever idle.
    if (world.has(e, PickupClaim)) continue;
    const loaded = (world.tryGet(e, Carrying)?.amount ?? 0) > 0;
    // An empty-handed walker's errand starts where his walk ends, so a store judged from a node he passes
    // may lie beyond it, and the failed fetch would walk him back to that node on every pass.
    if (!loaded && isTravelling(world, e)) continue;
    // A builder holding a road or wall site lands its one strike first: the claim keeps every other
    // builder off that site while he is away.
    if (holdsSoloSite(world, e)) continue;
    // A tower's garrison leaves the wall for mead, spices or burning shots alone; the player sends him for
    // the rest. Owner's ruling.
    const post = towerPostFor(world, ctx, e);
    const taker = grantTakerOf(ctx.content, jobType);
    const fighter = isFighterJob(ctx.content, jobType);
    const kept = reads.keptFrom(owner, assistantGrantGroupOf(ctx.content, jobType));

    const wanted = fighter ? reads.fightersOrder(owner, covered) : covered;
    const heldAtStart = reads.underwayAtStart?.get(owner);
    const eq = world.tryGet(e, Equipment);
    const upgrade = reads.upgrades(owner) && upgradeDue(ctx.content, e, ctx.tick, eq);
    // Resolved once, and only when a grant has both a free slot and spare stock.
    let route: GrantRoute | undefined;
    for (let w = 0; w < wanted.length; w++) {
      const spec = wanted[w] as GrantSpec;
      if (keepsPost(world, spec, post)) continue;
      if (spec.lined && !bearsLined(world, ctx, spec, e)) continue;
      if (fighter && spec.forCompany) continue;
      const slot = grantSlotFor(ctx.content, spec, eq, taker, kept, upgrade);
      if (slot === null) continue;
      if (
        spec.raisesExperience &&
        !settlerUnderExperienceLimit(world, ctx, e, jobType, reads.experienceLimit(owner))
      )
        continue;
      const goodType = spec.goodType;
      const underway = (heldAtStart?.get(goodType) ?? 0) + stampedHere.of(owner, goodType);
      if (!stockExceeds(stock, owner, spec, underway)) continue;
      const place = spec.lined ? reads.turns.placeOf(owner, goodType, e) : 0;
      if (place === null) continue;
      route ??= grantRouteFor(pass, e, owner);
      const here = route.here;
      const src = lenderInReach(pass, reads, spec, owner, route);
      if (src === null) continue; // nothing reachable through this settler's signpost network
      if (place > 0) {
        const ahead = reads.turns.ahead(owner, spec, place, nodeUnder(world, pass.terrain, src) ?? here);
        if (ahead > 0 && !stockExceeds(stock, owner, spec, underway + ahead)) continue;
      }
      world.add(e, EquipOrder, {
        group: spec.category,
        slot,
        goodType,
        // A spot on a delivery walk is no place to come back to: the economy re-tasks him at the store.
        // A posted man goes straight up his tower.
        returnTo: post !== null || loaded ? null : here,
        stage: 'acquire',
        issuer: 'assistant-grant',
        queued: [],
      });
      wakeIdle(world, e); // planned onto the errand this pass
      stampedHere.add(owner, goodType);
      reads.dropLends();
      break; // one errand per settler; it chains the rest of its slots from the store
    }
  }
}

/** A store in the settler's `route` lending one of `spec`'s sources, or null: the first source's nearest,
 *  as the grant reads little more than whether a store is found; the errand picks its own. */
function lenderInReach(
  pass: PlannerPass,
  reads: GrantPassReads,
  spec: GrantSpec,
  owner: number,
  route: GrantRoute,
): Entity | null {
  for (let i = 0; i < spec.sources.length; i++) {
    const source = spec.sources[i] as number;
    const store = nearestStoreHoldingWithin(
      pass.targets.bands,
      pass.world,
      route.here,
      route.here, // by distance, a cheaper rank than the walk
      source,
      owner,
      pass.supply,
      route.gate,
      route.veto,
      'pass-over',
      reads.lends(owner, source),
      ANY_UNITS,
    );
    if (store !== null) return store;
  }
  return null;
}

/** What {@link dispatchAssistantGrants} reads once per granting player and pass rather than per settler.
 *  Methods, not closures, since a closure call allocates its scope on this every-tick pass. */
class GrantPassReads {
  /** The errands under way at the pass start, manual orders included, so the assistant also respects a
   *  unit the player already sent someone after. Read once, before this pass stamps any errand, and not
   *  read again while it stamps them: the errands stamped here are counted apart. */
  underwayAtStart: ReadonlyMap<number, ReadonlyMap<number, number>> | undefined;
  private readonly coverableByPlayer = new Map<number, readonly GrantSpec[]>();
  private readonly fightersByPlayer = new Map<number, readonly GrantSpec[]>();
  private readonly withheld = new Map<number, Readonly<Record<AssistantGrantGroup, readonly number[]>>>();
  private readonly upgradesByPlayer = new Map<number, boolean>();
  private readonly experienceLimits = new Map<number, number>();
  private readonly lendsByPlayer = new Map<number, Map<number, StoreLends>>();

  readonly turns: DraughtTurns<GrantSpec>;

  constructor(
    private readonly pass: PlannerPass,
    private readonly stock: FetchableStock,
  ) {
    this.turns = new DraughtTurns(pass.world, pass.ctx, awaitsLined);
  }

  /** The player's grants its stock covers at the pass start. One it does not cover stays uncovered all
   *  pass: the stock holds still while the pass stamps errands, and a stamp only adds units underway. */
  coverable(player: number, wanted: readonly GrantSpec[]): readonly GrantSpec[] {
    let specs = this.coverableByPlayer.get(player);
    if (specs === undefined) {
      this.underwayAtStart ??= equipFetchesHeld(this.pass.world);
      const held = this.underwayAtStart.get(player);
      const covered: GrantSpec[] = [];
      for (let i = 0; i < wanted.length; i++) {
        const spec = wanted[i] as GrantSpec;
        if (stockExceeds(this.stock, player, spec, held?.get(spec.goodType) ?? 0)) covered.push(spec);
      }
      specs = covered;
      this.coverableByPlayer.set(player, specs);
    }
    return specs;
  }

  /** The player's `covered` grants in {@link raiseLast} order. */
  fightersOrder(player: number, covered: readonly GrantSpec[]): readonly GrantSpec[] {
    let specs = this.fightersByPlayer.get(player);
    if (specs === undefined) {
      specs = raiseLast(covered);
      this.fightersByPlayer.set(player, specs);
    }
    return specs;
  }

  /** The player's goods withheld from `group`. */
  keptFrom(player: number, group: AssistantGrantGroup): readonly number[] {
    let byGroup = this.withheld.get(player);
    if (byGroup === undefined) {
      const { world } = this.pass;
      byGroup = {
        civilians: assistantWithheldGoods(world, player, 'civilians'),
        workers: assistantWithheldGoods(world, player, 'workers'),
        soldiers: assistantWithheldGoods(world, player, 'soldiers'),
      };
      this.withheld.set(player, byGroup);
    }
    return byGroup[group];
  }

  upgrades(player: number): boolean {
    let on = this.upgradesByPlayer.get(player);
    if (on === undefined) {
      on = assistantUpgradesTools(this.pass.world, player);
      this.upgradesByPlayer.set(player, on);
    }
    return on;
  }

  experienceLimit(player: number): number {
    let limit = this.experienceLimits.get(player);
    if (limit === undefined) {
      limit = assistantExperienceLimit(this.pass.world, player);
      this.experienceLimits.set(player, limit);
    }
    return limit;
  }

  /** The player's lend verdicts for `goodType`, kept until an errand is stamped, which may claim a unit:
   *  most takers find no store in reach, and the stores near one taker are near the next. */
  lends(player: number, goodType: number): StoreLends {
    let byGood = this.lendsByPlayer.get(player);
    if (byGood === undefined) {
      byGood = new Map();
      this.lendsByPlayer.set(player, byGood);
    }
    let verdicts = byGood.get(goodType);
    if (verdicts === undefined) {
      const { pass } = this;
      verdicts = storeLendVerdicts(pass.targets.bands, pass.world, goodType, player, pass.supply);
      byGood.set(goodType, verdicts);
    }
    return verdicts;
  }

  dropLends(): void {
    this.lendsByPlayer.clear();
  }
}

/** A settler's store-search inputs, read once per beat visit: the node he sets out from, the goods search
 *  there, and the goals he cannot reach. */
interface GrantRoute {
  readonly here: NodeId;
  readonly gate: SpatialGate | undefined;
  readonly veto: ((cell: NodeId) => boolean) | undefined;
}

function grantRouteFor(pass: PlannerPass, e: Entity, owner: number): GrantRoute {
  const { world, ctx, terrain } = pass;
  const p = world.get(e, Position);
  const here =
    doorstepOf(world, terrain, e) ??
    terrain.nodeAtClamped(nodeHxOfPosition(p.x, p.y), nodeHyOfPosition(p.x, p.y));
  return {
    here,
    gate: outsideZone(
      pass.targets.bands.goodsGate(here, owner),
      assistantZone(world, ctx.content, terrain, e),
      here,
    ),
    veto: unreachableGoalVeto(world, ctx, e),
  };
}

/** Whether `e` holds an arming booking ({@link AssistantRecruit}) whose weapon is not yet paid. */
function awaitsRecruitWeapon(world: World, e: Entity): boolean {
  const booking = world.tryGet(e, AssistantRecruit);
  return booking !== undefined && booking.intent !== 'trainSoldiers' && !booking.armed;
}

function holdsSoloSite(world: World, e: Entity): boolean {
  const site = world.tryGet(e, SiteAssignment)?.site;
  return site !== undefined && isSoloSite(world, site) && holdsSiteClaim(world, site, e);
}

/** Each granting player's specs, strongest first: by tool rank, a good kept to soldiers before the rest,
 *  then by rated uses (the big potion before the small one), then ascending good id (boots carry neither
 *  and sort by id). A granted id whose content lost its `equip` class is dropped. */
function collectGrantSpecs(world: World, ctx: SystemContext): ReadonlyMap<number, readonly GrantSpec[]> {
  const membership =
    world.componentGeneration(AssistantGrants) + world.componentGeneration(AssistantPairGrants);
  const values =
    world.componentValueGeneration(AssistantGrants) + world.componentValueGeneration(AssistantPairGrants);
  const held = grantSpecMemo.get(world);
  if (
    held !== undefined &&
    held.content === ctx.content &&
    held.membership === membership &&
    held.values === values
  ) {
    return held.byPlayer;
  }
  const byPlayer = new Map<number, readonly GrantSpec[]>();
  const goods = contentIndex(ctx.content).goods;
  for (const e of world.canonicalQuery(AssistantGrants)) {
    const { player, goods: granted } = world.get(e, AssistantGrants);
    if (byPlayer.has(player)) continue; // lowest-id carrier wins (the rules-singleton convention)
    const pairs = playerGoodList(world, AssistantPairGrants, player);
    const specs: (GrantSpec & { readonly uses: number })[] = [];
    for (const goodType of granted) {
      const equip = goods.get(goodType)?.equip;
      if (equip === undefined) continue;
      const equivalents = drinkEquivalents(ctx.content, goodType, equip);
      specs.push({
        goodType,
        sources: sourceFormsOf(ctx.content, goodType),
        category: equip.category,
        units: pairs.includes(goodType) ? PAIR_GRANT_UNITS : 1,
        ...(equivalents === null ? {} : { equivalents }),
        toolRank: toolRankOf(equip),
        leavesPost:
          (equip.needDrainRelief !== undefined && equip.restorePct === undefined) ||
          equip.mealBonusPct !== undefined ||
          equip.burningShots === true,
        soldierOnly: equip.soldierOnly === true,
        melee: isMeleeDraught(equip),
        burns: equip.burningShots === true,
        lined: hasWeaponLine(equip),
        thrown: equip.thrown !== undefined,
        forCompany: equip.companyHoldSeconds !== undefined,
        raisesExperience: equip.experienceGainPct !== undefined,
        uses: equip.uses ?? 0,
      });
    }
    specs.sort(
      (a, b) => b.toolRank - a.toolRank || soldierFirst(a, b) || b.uses - a.uses || a.goodType - b.goodType,
    );
    byPlayer.set(
      player,
      specs.map(({ uses: _uses, ...spec }) => spec),
    );
  }
  grantSpecMemo.set(world, { content: ctx.content, membership, values, byPlayer });
  return byPlayer;
}

/** A good kept to soldiers before the rest: a soldier's food is in his bag before his mead. */
function soldierFirst(a: GrantSpec, b: GrantSpec): number {
  return (b.soldierOnly ? 1 : 0) - (a.soldierOnly ? 1 : 0);
}

/** `specs` as a fighter takes them, an experience raise last: his few bag places go first to what helps him
 *  live through a fight. Authored. */
function raiseLast(specs: readonly GrantSpec[]): readonly GrantSpec[] {
  const raises = specs.filter((spec) => spec.raisesExperience);
  return raises.length === 0 ? specs : [...specs.filter((spec) => !spec.raisesExperience), ...raises];
}

/** The grant specs of the AssistantGrants generations they were read at, per world. */
const grantSpecMemo = new WeakMap<
  World,
  {
    readonly content: ContentSet;
    readonly membership: number;
    readonly values: number;
    readonly byPlayer: ReadonlyMap<number, readonly GrantSpec[]>;
  }
>();

/** The effects of a drink (a misc good that wears: mead, a potion, food, spices), as the keys of its
 *  `restorePct`, its drain relief, its meal bonus and the kind of healing it starts, or null for any other
 *  wearable. */
function drinkEffects(equip: EquipClass): ReadonlySet<string> | null {
  if (equip.category !== 'misc' || !equip.wears) return null;
  const effects = new Set(Object.keys(equip.restorePct ?? {}));
  if (equip.needDrainRelief !== undefined) effects.add('drainRelief');
  if (equip.mealBonusPct !== undefined) effects.add('mealBonus');
  if (equip.mend !== undefined) effects.add(equip.mend.kind);
  return effects.size === 0 ? null : effects;
}

/** Whether a bag place holds one of `goods`, loose or in a bundle. */
export function holdsAnyOf(slot: EquipmentSlot, goods: ReadonlySet<number> | null | undefined): boolean {
  return goods != null && unitsAt(slot).some((unit) => goods.has(unit.goodType));
}

/** The drink effects a good that holds hunger and fatigue still makes pointless. */
const BODY_NEED_EFFECTS: ReadonlySet<string> = new Set(['drainRelief', 'fatigue', 'hunger', 'mealBonus']);

/** The other goods that meet the want `equip`'s drink meets: a drink doing all it does (the small and big
 *  potion of one kind), and for mead, spices or a food or stamina draught the goods holding those bars still.
 *  Null when `equip` is no drink or nothing else meets its want. */
export function drinkEquivalents(
  content: ContentSet,
  goodType: number,
  equip: EquipClass,
): ReadonlySet<number> | null {
  const effects = drinkEffects(equip);
  if (effects === null) return null;
  const wanted = [...effects];
  const servesBodyOnly = wanted.every((key) => BODY_NEED_EFFECTS.has(key));
  const same = new Set<number>();
  for (const good of content.goods) {
    if (good.typeId === goodType || good.equip === undefined) continue;
    const other = drinkEffects(good.equip);
    const doesAll = other !== null && wanted.every((key) => other.has(key));
    if (doesAll || (servesBodyOnly && good.equip.holdsBodyNeeds === true)) same.add(good.typeId);
  }
  return same.size === 0 ? null : same;
}

/**
 * The slot a grant of `spec` would fill, or null when the settler is already covered: a named group
 * takes slot 0 when empty, a misc grant the first empty row, else the row it is packed in
 * ({@link packingPlaceIn}), unless the bag already carries the spec's units of the good or one of its
 * equivalents, so a mead grant is one bottle each. Empty slots only: a tool upgrade is {@link grantSlotFor}'s.
 */
function freeSlotFor(
  content: ContentSet,
  eq: EquipmentData | undefined,
  spec: GrantSpec,
  soldier: boolean,
): number | null {
  if (spec.category !== 'misc') {
    return eq === undefined || equipSlotValue(eq, spec.category, 0) === null ? 0 : null;
  }
  if (eq === undefined) return 0;
  if (unitsCarried(eq.misc, spec.goodType) >= spec.units) return null;
  let free: number | null = null;
  for (let i = 0; i < eq.misc.length; i++) {
    const held = eq.misc[i];
    if (held == null) free ??= i;
    else if (holdsAnyOf(held, spec.equivalents)) return null;
  }
  if (free !== null) return free;
  const packs = packingPlaceIn(content, eq.misc, spec.goodType, soldier);
  return packs < 0 ? null : packs;
}

/** The slot `spec` fills for a settler wearing `eq`, or null when it is not his: a tool for a `toolless`
 *  trade, a soldier's good for a man who is no `soldier`, an experience raise for one whose trade it does not
 *  help (`learner` false), a good `kept` from his group, or a want he already meets. With `upgrade`, a tool
 *  weaker than `spec` is a want too. */
function grantSlotFor(
  content: ContentSet,
  spec: GrantSpec,
  eq: EquipmentData | undefined,
  taker: GrantTaker,
  kept: readonly number[],
  upgrade: boolean,
): number | null {
  const { toolless, soldier, learner } = taker;
  if (toolless && spec.category === 'tool') return null; // its boots and misc grants still apply
  if (spec.soldierOnly && !soldier) return null;
  if (spec.raisesExperience && !learner) return null;
  if (kept.includes(spec.goodType)) return null; // withheld from his group
  const free = freeSlotFor(content, eq, spec, soldier);
  if (free !== null || !upgrade || spec.category !== 'tool' || eq === undefined) return free;
  const held = equipSlotValue(eq, 'tool', 0);
  return held !== null && heldToolRank(content, held) < spec.toolRank ? 0 : null;
}

/** What a man's trade decides of the grants he takes. */
interface GrantTaker {
  /** His trade works with no tool ({@link toolHelpsJob} false). */
  readonly toolless: boolean;
  readonly soldier: boolean;
  /** A raise of experience helps his job ({@link experienceRaiseHelpsJob}). */
  readonly learner: boolean;
}

/** Each trade's {@link GrantTaker}, per content set, so the every-tick pass reads it instead of building it. */
const grantTakers = new WeakMap<ContentSet, Map<number, GrantTaker>>();

function grantTakerOf(content: ContentSet, jobType: number): GrantTaker {
  let byJob = grantTakers.get(content);
  if (byJob === undefined) {
    byJob = new Map();
    grantTakers.set(content, byJob);
  }
  let taker = byJob.get(jobType);
  if (taker === undefined) {
    taker = {
      toolless: !toolHelpsJob(content, jobType),
      soldier: isSoldierJob(content, jobType),
      learner: experienceRaiseHelpsJob(content, jobType),
    };
    byJob.set(jobType, taker);
  }
  return taker;
}

/** A tool good's rank: production bonus first, the work factor breaking a tie. 0 for any other good. */
function toolRankOf(equip: EquipClass): number {
  if (equip.category !== 'tool') return 0;
  return (equip.productionBonusPct ?? 0) * TOOL_RANK_BONUS_WEIGHT + (equip.workFactorPct ?? 0);
}

/** Scales the production bonus past any work factor in {@link toolRankOf}, so the factor only breaks ties. */
const TOOL_RANK_BONUS_WEIGHT = 10_000;

function heldToolRank(content: ContentSet, held: EquipmentSlot): number {
  const equip = contentIndex(content).goods.get(held.goodType)?.equip;
  return equip === undefined ? 0 : toolRankOf(equip);
}

/** Whether `e`'s beat visit on `tick` weighs a tool upgrade: on every {@link UPGRADE_VISIT_STRIDE_WORN}th
 *  visit for a worn tool, every {@link UPGRADE_VISIT_STRIDE_FRESH}th for a fresher one, staggered by id. */
function upgradeDue(content: ContentSet, e: Entity, tick: number, eq: EquipmentData | undefined): boolean {
  const held = eq === undefined ? null : equipSlotValue(eq, 'tool', 0);
  if (held === null) return false; // an empty slot is a plain grant
  const stride = isWornAtMost(content, held, UPGRADE_WORN_DIVISOR)
    ? UPGRADE_VISIT_STRIDE_FRESH
    : UPGRADE_VISIT_STRIDE_WORN;
  return (Math.floor(tick / ASSISTANT_SCAN_PERIOD_TICKS) + e) % stride === 0;
}

/** A grant the assistant still owes one settler: the good and the slot it fills. */
export interface OwedGrant {
  readonly goodType: number;
  readonly category: EquipCategory;
  readonly slot: number;
}

/**
 * The grants `e`'s owner still owes him, strongest first: each good his trade, group and arms may take, in
 * the turn of his weapon for a good with a weapon line, with a free slot for it (or a weaker tool,
 * while the upgrade switch is on) and a unit of his side's stock that no errand underway holds, wherever it
 * lies. The dispatch's rules without its beat and its walk-off gates, for an errand out at a store to chain
 * its next fetch; a tower's garrison chains none.
 */
export function owedAssistantGrants(world: World, ctx: SystemContext, e: Entity): OwedGrant[] {
  const owner = ownerOf(world, e);
  const jobType = heldJobOf(world, ctx.content, e);
  if (owner === undefined || jobType === null || !mayChangeEquipment(world, e)) return [];
  if (towerPostFor(world, ctx, e) !== null) return [];
  const granted = collectGrantSpecs(world, ctx).get(owner);
  if (granted === undefined) return [];
  const fighter = isFighterJob(ctx.content, jobType);
  const wanted = fighter ? raiseLast(granted) : granted;
  const taker = grantTakerOf(ctx.content, jobType);
  const kept = assistantWithheldGoods(world, owner, assistantGrantGroupOf(ctx.content, jobType));
  const upgrade = assistantUpgradesTools(world, owner);
  const eq = world.tryGet(e, Equipment);
  const stock = FetchableStock.of(world, ctx);
  const underway = equipFetchesHeld(world).get(owner);
  const owed: OwedGrant[] = [];
  let turns: DraughtTurns<GrantSpec> | undefined;
  for (let i = 0; i < wanted.length; i++) {
    const spec = wanted[i] as GrantSpec;
    if (spec.lined && !bearsLined(world, ctx, spec, e)) continue;
    const slot = grantSlotFor(ctx.content, spec, eq, taker, kept, upgrade);
    const held = underway?.get(spec.goodType) ?? 0;
    if (slot === null || !stockExceeds(stock, owner, spec, held)) continue;
    if (
      spec.raisesExperience &&
      !settlerUnderExperienceLimit(world, ctx, e, jobType, assistantExperienceLimit(world, owner))
    )
      continue;
    if (spec.lined) {
      turns ??= new DraughtTurns(world, ctx, awaitsLined);
      const place = turns.placeOf(owner, spec.goodType, e);
      if (place === null) continue;
      // He stands at the store, and awaits the unit himself only in his own place.
      const at = nodeUnder(world, ctx.terrain, e);
      const ahead = at === null ? 0 : turns.ahead(owner, spec, place, at);
      if (ahead > 0 && !stockExceeds(stock, owner, spec, held + ahead)) continue;
    }
    owed.push({ goodType: spec.goodType, category: spec.category, slot });
  }
  return owed;
}

/** Units counted per player and good, made only for the pairs counted. */
class PlayerGoodCounts {
  private readonly byPlayer = new Map<number, Map<number, number>>();

  of(player: number, goodType: number): number {
    return this.byPlayer.get(player)?.get(goodType) ?? 0;
  }

  add(player: number, goodType: number): void {
    let byGood = this.byPlayer.get(player);
    if (byGood === undefined) {
      byGood = new Map();
      this.byPlayer.set(player, byGood);
    }
    byGood.set(goodType, (byGood.get(goodType) ?? 0) + 1);
  }
}

const byId = (e: Entity): number => e;

/** The beat of the scan period `e` is considered on. */
function grantBeatOf(e: Entity): number {
  return e % ASSISTANT_SCAN_PERIOD_TICKS;
}

/** The settlers bucketed by scan beat, ascending id, kept per world from a feed of settler births and
 *  deaths, so a tick visits its own beat's slice instead of the whole roster. */
class GrantBeats {
  private readonly beats: Entity[][] = Array.from({ length: ASSISTANT_SCAN_PERIOD_TICKS }, () => []);
  private readonly feed: ChangeFeed;
  private readonly refreshEntity = (e: Entity): void => this.refresh(e);

  constructor(private readonly world: World) {
    this.feed = world.watchChanges([Settler], []);
    this.rebuild();
  }

  /** The settlers, ascending-id, whose grant beat falls on `tick`: those with `(e + tick) % period === 0`. */
  due(tick: number): readonly Entity[] {
    if (this.feed.pending && this.feed.drain(this.refreshEntity)) this.rebuild();
    return this.beatOf(
      (ASSISTANT_SCAN_PERIOD_TICKS - (tick % ASSISTANT_SCAN_PERIOD_TICKS)) % ASSISTANT_SCAN_PERIOD_TICKS,
    );
  }

  private refresh(e: Entity): void {
    const beat = this.beatOf(grantBeatOf(e));
    const wanted = this.world.has(e, Settler);
    if (wanted === includesSortedId(beat, e, byId)) return;
    if (wanted) insertSortedById(beat, e, byId);
    else removeSortedById(beat, e, byId);
  }

  private rebuild(): void {
    for (const beat of this.beats) beat.length = 0;
    for (const e of this.world.canonicalQuery(Settler)) this.beatOf(grantBeatOf(e)).push(e);
  }

  private beatOf(beat: number): Entity[] {
    const settlers = this.beats[beat];
    if (settlers === undefined) throw new Error(`assistantGrants: no scan beat ${beat}`);
    return settlers;
  }

  verify(): string[] {
    if (this.feed.pending && this.feed.drain(this.refreshEntity)) this.rebuild();
    const problems: string[] = [];
    const fresh = this.beats.map((): Entity[] => []);
    for (const e of this.world.canonicalQuery(Settler)) fresh[grantBeatOf(e)]?.push(e);
    this.beats.forEach((held, beat) => {
      const want = fresh[beat] ?? [];
      if (held.length !== want.length || held.some((e, i) => want[i] !== e)) {
        problems.push(`assistantGrants settlers on beat ${beat} diverge from a fresh scan`);
      }
    });
    return problems;
  }
}

const grantBeats = new WeakMap<World, GrantBeats>();

function dueThisBeat(world: World, tick: number): readonly Entity[] {
  let held = grantBeats.get(world);
  if (held === undefined) {
    const created = new GrantBeats(world);
    world.registerCacheVerifier('assistantGrantBeats', () => created.verify());
    grantBeats.set(world, created);
    held = created;
  }
  return held.due(tick);
}
