import type { ContentSet } from '@open-northland/data';
import {
  Age,
  Building,
  type BuildingTypeCount,
  Equipment,
  type EquipmentData,
  enemyBuildingsRazedByType,
  enemySoldiersKilledByKit,
  Female,
  GEAR_SLOT_UNITS,
  type HistoryTotal,
  HUNGER_CAUSES,
  HUNGER_SAMPLE_PARTS,
  type HungerCause,
  hungerCauseOf,
  type PlayerSample,
  playerCombatLedger,
  playerExperience,
  playerFood,
  playerHunger,
  playerLedger,
  Residence,
  SettlerNeeds,
  SettlerProgress,
  type SoldierKitCount,
  soldierKitKey,
  zeroHistoryTotals,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { type Fixed, fx, ONE, ZERO } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import { ownedBuildings, ownedSettlers } from '../ai-shared/seat-roster.js';
import type { SystemContext } from '../context.js';
import { carriedMealPct, foldFormedGoods } from '../equipment/forming.js';
import { homeFamilyCapacity } from '../family/home-quality.js';
import { builtHomeType, familyCountOf } from '../family/households.js';
import { reliefSpares, uncountedHunger } from '../lifecycle/needs/levels.js';
import { personalFightPoints } from '../progression/index.js';
import { edibleGoodFormOf, foldDishes, hasNoTrade, isFighter } from '../readviews/index.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { seatStockOf, workerPostsOf } from '../stores/index.js';
import { foodMadeByDish, foodUsed } from './food.js';

const FULL_PCT = 100;

/** A building type's posts, every slot's head count summed. */
function postsOfType(ctx: SystemContext, buildingType: number): number {
  let posts = 0;
  for (const post of workerPostsOf(ctx.content, buildingType)) posts += post.count;
  return posts;
}

/** A building's staffing as the history counts it: workers bound to it over its type's posts, or for a
 *  finished home the families living in it over the families it takes. */
export interface BuildingStaffing {
  readonly staffed: number;
  readonly posts: number;
  readonly home: boolean;
}

/** {@link BuildingStaffing} of `e`, of `buildingType`; `postsByType` memoizes the type's posts over one
 *  pass. */
export function buildingStaffing(
  world: World,
  ctx: SystemContext,
  e: Entity,
  buildingType: number,
  postsByType: Map<number, number>,
): BuildingStaffing {
  const home = builtHomeType(world, ctx, e);
  if (home !== undefined) {
    return { staffed: familyCountOf(world, e), posts: homeFamilyCapacity(world, ctx, e, home), home: true };
  }
  let posts = postsByType.get(buildingType);
  if (posts === undefined) {
    posts = postsOfType(ctx, buildingType);
    postsByType.set(buildingType, posts);
  }
  return { staffed: assignedWorkers(world, e).length, posts, home: false };
}

function addWornSlot(worn: Map<number, number>, slot: { readonly goodType: number } | null): void {
  if (slot !== null) worn.set(slot.goodType, (worn.get(slot.goodType) ?? 0) + GEAR_SLOT_UNITS);
}

/** Add the goods `equipment`'s slots hold to `worn`, one unit a slot. */
function addWorn(worn: Map<number, number>, equipment: Readonly<EquipmentData> | undefined): void {
  if (equipment === undefined) return;
  addWornSlot(worn, equipment.boots);
  addWornSlot(worn, equipment.tool);
  addWornSlot(worn, equipment.weapon);
  addWornSlot(worn, equipment.armor);
  for (const slot of equipment.misc) addWornSlot(worn, slot);
}

/** What the time since the living's bars were stored took off their food bars by cause, and what each good's
 *  relief kept of it: no write has counted it yet. */
interface UncountedHunger {
  readonly lost: Map<HungerCause, Fixed>;
  readonly spared: Map<number, Fixed>;
}

function countPeople(
  world: World,
  ctx: SystemContext,
  player: number,
  totals: Record<HistoryTotal, number>,
  worn: Map<number, number>,
  uncounted: UncountedHunger,
): Map<number, SoldierKitCount> {
  const kits = new Map<number, SoldierKitCount>();
  for (const e of ownedSettlers(world, player)) {
    const equipment = world.tryGet(e, Equipment);
    addWorn(worn, equipment);
    if (world.has(e, Residence)) totals.housedPeople++;
    if (world.has(e, Age)) {
      totals.children++;
      continue;
    }
    const needs = world.tryGet(e, SettlerNeeds);
    if (needs !== undefined) {
      const cause = hungerCauseOf(needs.drain, 'time');
      const { lost, spared } = uncounted;
      lost.set(cause, fx.add(lost.get(cause) ?? ZERO, uncountedHunger(needs, ctx.tick)));
      const good = needs.reliefGood;
      if (good !== undefined) {
        spared.set(good, fx.add(spared.get(good) ?? ZERO, reliefSpares(needs, needs.asOf, ctx.tick)));
      }
    }
    if (!isFighter(world, ctx.content, e)) {
      totals.adults++;
      if (world.has(e, Female)) totals.adultWomen++;
      else totals.adultMen++;
      if (hasNoTrade(world, e)) totals.idleAdults++;
      continue;
    }
    totals.soldiers++;
    if (needs !== undefined && needs.drain !== 'none') totals.eatingSoldiers++;
    const key = soldierKitKey(equipment?.weapon?.goodType, equipment?.armor?.goodType);
    let kit = kits.get(key);
    if (kit === undefined) {
      kit = { soldiers: 0, experience: 0 };
      kits.set(key, kit);
    }
    kit.soldiers++;
    const progress = world.tryGet(e, SettlerProgress);
    if (progress !== undefined) kit.experience += personalFightPoints(progress.experience);
  }
  return kits;
}

function countBuildings(
  world: World,
  ctx: SystemContext,
  player: number,
  totals: Record<HistoryTotal, number>,
): Map<number, BuildingTypeCount> {
  const types = new Map<number, BuildingTypeCount>();
  const postsByType = new Map<number, number>();
  for (const e of ownedBuildings(world, player)) {
    const building = world.get(e, Building);
    if (building.built < ONE) continue;
    totals.buildings++;
    const { staffed, posts, home } = buildingStaffing(world, ctx, e, building.buildingType, postsByType);
    if (home) {
      totals.housedFamilies += staffed;
      totals.housingFamilies += posts;
    }
    const count = types.get(building.buildingType);
    if (count === undefined) types.set(building.buildingType, { standing: 1, staffed, posts });
    else {
      count.standing++;
      count.staffed += staffed;
      count.posts += posts;
    }
  }
  return types;
}

/** `player`'s hunger so far by cause with the `uncounted` of the living, in the parts a sample counts it
 *  in. */
function hungerSample(world: World, player: number, uncounted: UncountedHunger): Map<number, number> {
  const { lost } = playerHunger(world, player);
  return new Map(
    HUNGER_CAUSES.map((cause, index) => [
      index,
      sampleParts(fx.add(lost[cause], uncounted.lost.get(cause) ?? ZERO)),
    ]),
  );
}

/** A food bar's worth of `energy` in the parts a sample counts it in. */
function sampleParts(energy: Fixed): number {
  return fx.toInt(fx.mulInt(energy, HUNGER_SAMPLE_PARTS));
}

/** The uses of the carried goods that spare `player`'s food and what each good gave the food bars, less the
 *  meal the food in a formed good would have been by itself: what is left of it is the drink's or the
 *  spices' doing. Each use pays its share of that meal, so a unit opened and lost pays for what it gave. An
 *  approximation for a unit formed from an opened part, whose fewer uses hold the whole meal. */
function aidSample(
  world: World,
  content: ContentSet,
  player: number,
  uncounted: UncountedHunger,
): Pick<PlayerSample, 'aidUses' | 'aidEnergy'> {
  const aidUses = new Map<number, number>();
  const aidEnergy = new Map<number, number>();
  for (const [good, { uses, energy }] of playerHunger(world, player).aids) {
    aidUses.set(good, uses);
    const parts = sampleParts(fx.add(energy, uncounted.spared.get(good) ?? ZERO));
    const ratedUses = contentIndex(content).goods.get(good)?.equip?.uses ?? 1;
    const ownMeals = (uses * carriedMealPct(content, good)) / ratedUses;
    aidEnergy.set(good, Math.max(0, parts - Math.trunc((ownMeals * HUNGER_SAMPLE_PARTS) / FULL_PCT)));
  }
  return { aidUses, aidEnergy };
}

/**
 * What `player` holds now, with `technologies` discovered. A dish counts as its edible form, the good it
 * is stocked and eaten as, so a food's produced, consumed and held meet on one good. Costs one pass over
 * the seat's people and one over its buildings through the owner rosters, and one stock read per good of
 * the content.
 */
export function playerSample(
  world: World,
  ctx: SystemContext,
  player: number,
  technologies: number,
): PlayerSample {
  const totals = zeroHistoryTotals();
  const worn = new Map<number, number>();
  const uncounted: UncountedHunger = { lost: new Map(), spared: new Map() };
  const soldierKits = countPeople(world, ctx, player, totals, worn, uncounted);
  const buildingTypes = countBuildings(world, ctx, player, totals);
  const held = seatStockOf(world, player);
  const stock = new Map<number, number>();
  for (const { typeId } of ctx.content.goods) {
    const units = held.units(typeId);
    if (units <= 0) continue;
    const form = edibleGoodFormOf(ctx.content, typeId);
    stock.set(form, (stock.get(form) ?? 0) + units);
  }
  const ledger = playerLedger(world, player);
  const food = playerFood(world, player);
  const war = playerCombatLedger(world, player);
  const soldiersKilled = enemySoldiersKilledByKit(war);
  const buildingsRazed = enemyBuildingsRazedByType(war);
  const experience = playerExperience(world, player);
  totals.technologies = technologies;
  totals.mealEnergy = sampleParts(playerHunger(world, player).meals);
  totals.settlersBorn = ledger.settlersBorn;
  totals.humansDied = ledger.humansDied;
  totals.soldiersDied = ledger.soldiersDied;
  totals.humansKilled = ledger.humansKilled;
  totals.buildingsFinished = ledger.buildingsFinished;
  for (const lost of war.buildingsLost.values()) totals.buildingsLost += lost;
  for (const killed of soldiersKilled.values()) totals.enemySoldiersKilled += killed;
  for (const razed of buildingsRazed.values()) totals.enemyBuildingsRazed += razed;
  for (const trained of ledger.settlersTrained.values()) totals.settlersTrained += trained;
  return {
    totals,
    stock,
    worn: foldFormedGoods(ctx.content, worn),
    produced: foldDishes(ctx.content, ledger.goodsProduced),
    consumed: foldDishes(ctx.content, foldFormedGoods(ctx.content, ledger.goodsConsumed)),
    foodMade: foodMadeByDish(ctx.content, ledger, food),
    foodUsed: foodUsed(ctx.content, ledger, food),
    hunger: hungerSample(world, player, uncounted),
    ...aidSample(world, ctx.content, player, uncounted),
    soldiersKilled,
    buildingsRazed,
    ...experience.flows,
    buildingTypes,
    soldierKits,
  };
}
