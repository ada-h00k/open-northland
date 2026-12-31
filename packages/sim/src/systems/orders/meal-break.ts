import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  AiOrder,
  Carrying,
  ClaimAnimalOrder,
  CurrentAtomic,
  EquipOrder,
  ErectSignpostOrder,
  ExploreOrder,
  ForageClaim,
  HaulingCart,
  hasMissionBehaviour,
  isScriptedEconomySeat,
  MealBreak,
  MealBreakRetry,
  MoveGoal,
  mapAiRuns,
  NeedOrder,
  NoRegeneration,
  OpenChestOrder,
  OrderQueue,
  ownerOf,
  PickupClaim,
  PlayerOrder,
  type QueueableOrderCommand,
  Rider,
  RouteMarch,
  Settler,
  SettlerNeeds,
  StandIn,
  VehicleStock,
  vehicleLoad,
} from '../../components/index.js';
import type { QueuedUnitOrder } from '../../components/settler.js';
import { contentIndex } from '../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import type { BattleFront } from '../conflict/battle-alert.js';
import type { SystemContext } from '../context.js';
import {
  beginDrink,
  carriesNeeds,
  drinkDueOnTheWay,
  NEED_CRITICAL_THRESHOLD,
  NEED_DRIVE_THRESHOLD,
  needLevel,
} from '../lifecycle/needs/index.js';
import { clearNavState } from '../movement/nav-state.js';
import { isEdibleFoodIn, isFighterJob } from '../readviews/index.js';
import { isTrader } from '../readviews/jobs.js';
import { crewsSiegeVehicle } from '../readviews/vehicles.js';
import { runsPlayerEquipErrand } from '../settlers/action-owner.js';

// Hunger takes a settler off its player orders, and out of a fight, at the level the HUD marks it, the
// last stretch before it costs hitpoints, so a scout sent along a long run of signposts eats instead of
// starving on it.
// Fatigue costs nothing and waits for the orders to run out. Named addition: the original checks no
// need while a player's command runs.

/** How long hunger leaves a settler's orders, its fight and its work walks alone after it got no meal, or
 *  after the player ordered it on regardless. Approximation: one failed food search per stretch of a long
 *  walk, not per node. */
export const MEAL_BREAK_RETRY_TICKS = 20 * TICKS_PER_SECOND;

/**
 * Whether hunger takes `e` off its player orders or its fight now. Carried draughts were drunk at the nodes
 * it walked onto or between its blows, mead on a stop of the way. A rider keeps to its vehicle; a moored
 * ship lands its own (`vehicles/shipboard-needs.ts`), and a siege engine's crew takes turns
 * (`vehicles/crew-meals.ts`).
 */
export function breaksForMeal(world: World, ctx: SystemContext, e: Entity): boolean {
  if (world.has(e, Rider)) return false;
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined || needLevel(needs, 'hunger', ctx.tick) < NEED_CRITICAL_THRESHOLD) return false;
  return mayLeaveForMeal(world, ctx, e);
}

/** Whether `e`'s equip errand is still fetching a draught that restores hunger. */
export function fetchesHungerDraught(world: World, ctx: SystemContext, e: Entity): boolean {
  const order = world.tryGet(e, EquipOrder);
  if (order?.stage !== 'acquire' || order.goodType === null) return false;
  return contentIndex(ctx.content).goods.get(order.goodType)?.equip?.restorePct?.hunger !== undefined;
}

/**
 * Whether hunger at the drive level, or a meal the player ordered, comes before the work `e` does now; on
 * an equip errand of the player's only hunger at the critical level does. False wherever the planner does
 * not take the settler to a meal, so the work goes on meanwhile: it brings a load home first
 * ({@link deliversBeforeNeeds}), talks first when ordered to, fetches
 * a draught for its hunger, or a {@link MealBreakRetry} runs.
 */
export function leavesWorkForMeal(world: World, ctx: SystemContext, e: Entity): boolean {
  const ordered = world.tryGet(e, NeedOrder)?.need;
  if (ordered === 'hunger') return !mealRetryPending(world, ctx, e);
  if (ordered === 'enjoyment') return false;
  if (ordered === undefined && runsPlayerEquipErrand(world, e)) {
    return !fetchesHungerDraught(world, ctx, e) && breaksForMeal(world, ctx, e);
  }
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined || needLevel(needs, 'hunger', ctx.tick) < NEED_DRIVE_THRESHOLD) return false;
  return !deliversBeforeNeeds(world, ctx, e) && mayLeaveForMeal(world, ctx, e);
}

/**
 * Whether `e` brings the load it carries to its place before it answers a need of its own accord (owner's
 * rule): a unit in its hands, or a carrier's goods in its hauling cart. Not once hunger or fatigue is
 * critical, not for a hungry settler whose load is food, which it eats on the spot, and not for a fighter.
 */
export function deliversBeforeNeeds(world: World, ctx: SystemContext, e: Entity): boolean {
  const inHand = world.tryGet(e, Carrying);
  const loaded = inHand !== undefined && inHand.amount > 0;
  if (!loaded && !haulsInCart(world, ctx, e)) return false;
  if (world.has(e, NeedOrder)) return false;
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined) return true;
  const hunger = needLevel(needs, 'hunger', ctx.tick);
  if (hunger >= NEED_CRITICAL_THRESHOLD) return false;
  if (needLevel(needs, 'fatigue', ctx.tick) >= NEED_CRITICAL_THRESHOLD) return false;
  if (loaded && hunger >= NEED_DRIVE_THRESHOLD && isEdibleFoodIn(ctx.content, inHand.goodType)) return false;
  const jobType = world.tryGet(e, Settler)?.jobType ?? null;
  return jobType === null || !isFighterJob(ctx.content, jobType);
}

/** Whether `e` is a carrier with goods in the hold of its hauling cart. A trader's hold is its stock, which
 *  it carries for good. */
function haulsInCart(world: World, ctx: SystemContext, e: Entity): boolean {
  const cart = world.tryGet(e, HaulingCart)?.vehicle;
  if (cart === undefined || isTrader(world, ctx.content, e)) return false;
  const stock = world.tryGet(cart, VehicleStock);
  return stock !== undefined && vehicleLoad(stock) > 0;
}

/** Whether a {@link MealBreakRetry} still holds hunger off `e`; one that has run out is dropped. */
function mealRetryPending(world: World, ctx: SystemContext, e: Entity): boolean {
  const retry = world.tryGet(e, MealBreakRetry);
  if (retry === undefined) return false;
  if (ctx.tick < retry.retryAt) return true;
  world.remove(e, MealBreakRetry);
  return false;
}

/**
 * Whether a hungry `e` may leave what it does to look for food. A soldier whose regeneration the player
 * prohibited keeps going, as it never leaves what it does to look for food; a map-scripted seat's fighter
 * is left to its seat's refill, so a march holds together, but the crew of a siege engine eats where no
 * refill comes, as its seat's map AI is off; and a unit a script controls keeps to the script's walk. Drops
 * a {@link MealBreakRetry} that has run out.
 */
export function mayLeaveForMeal(world: World, ctx: SystemContext, e: Entity): boolean {
  const jobType = world.tryGet(e, Settler)?.jobType ?? null;
  // A jobless settler never starves and the planner never visits it, so nothing would end its break.
  if (jobType === null || world.has(e, NoRegeneration)) return false;
  if (mealRetryPending(world, ctx, e)) return false;
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE)) return false;
  if (!carriesNeeds(world, ctx.content, e)) return false;
  const owner = ownerOf(world, e);
  if (owner === undefined || !isScriptedEconomySeat(world, owner) || !isFighterJob(ctx.content, jobType))
    return true;
  return !mapAiRuns(world, owner) && crewsSiegeVehicle(world, ctx.content, e);
}

/** Whether `e` eats or forages this moment. */
export function eatsNow(world: World, e: Entity): boolean {
  const kind = world.tryGet(e, CurrentAtomic)?.effect.kind;
  return kind === 'eat' || kind === 'forage';
}

/** Whether `e` walks to a bush or to food it has claimed, which it eats once it lifts it hungry. */
export function walksToFood(world: World, ctx: SystemContext, e: Entity): boolean {
  if (world.has(e, ForageClaim)) return true;
  const claim = world.tryGet(e, PickupClaim);
  return claim !== undefined && isEdibleFoodIn(ctx.content, claim.goodType);
}

/**
 * Apply an order the player gives `e` at once (not one lined up behind another), `apply` answering
 * whether it was taken. One taken on a meal break, or with hunger already at the critical level, is
 * obeyed: hunger leaves the settler's orders alone for {@link MEAL_BREAK_RETRY_TICKS}, since the player
 * may be pulling it out of danger. A refused order leaves the break as it was, and an order the commander of
 * a siege engine hands to it leaves his meals alone: the engine waits for him. An order of the computer's
 * (`byComputer`) leaves a meal under way alone, one to a man on a break waiting for its end
 * (`orderAfterMeal`), and holds no hunger off: it is given again at the next decision, so it would starve
 * the man. Run in the command system, before this tick's drain.
 */
export function obeyDespiteHunger(
  world: World,
  ctx: SystemContext,
  e: Entity,
  byComputer: boolean,
  apply: () => boolean,
): void {
  if (byComputer) {
    if (!world.has(e, MealBreak) && !eatsNow(world, e) && !walksToFood(world, ctx, e)) apply();
    return;
  }
  const needs = world.tryGet(e, SettlerNeeds);
  const hungry =
    needs !== undefined &&
    !crewsSiegeVehicle(world, ctx.content, e) &&
    (world.has(e, MealBreak) || needLevel(needs, 'hunger', ctx.tick - 1) >= NEED_CRITICAL_THRESHOLD);
  if (!apply() || !hungry) return;
  world.remove(e, MealBreak);
  world.add(e, MealBreakRetry, { retryAt: ctx.tick + MEAL_BREAK_RETRY_TICKS });
}

/** Hold `e`'s orders while the needs drive feeds it. */
export function startMealBreak(world: World, e: Entity): void {
  world.remove(e, MealBreakRetry);
  world.add(e, MealBreak, { hungry: true });
}

/**
 * Take `e`, on an order and standing on a node, off it for a meal: the order goes back to the head
 * of its queue, to start afresh once it has eaten, and an explore sweep or a patrol keeps its own marker
 * and orders its next leg then. The route goes too, so the planner sees the settler free and plans the meal.
 */
export function suspendWalkForMeal(world: World, terrain: TerrainGraph, e: Entity): void {
  suspendWalk(world, terrain, e);
  startMealBreak(world, e);
}

/**
 * Stop `e`, on an order and standing on a stop of its walk, to drink its mead there ({@link drinkDueOnTheWay});
 * false when none is due. The order goes back to the head of its queue as for a meal, and starts afresh
 * once the clip ends: a walk order parks behind it.
 */
export function suspendWalkToDrink(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  front: BattleFront,
  e: Entity,
): boolean {
  const draught = drinkDueOnTheWay(world, ctx, front, e);
  if (draught === null) return false;
  suspendWalk(world, terrain, e);
  beginDrink(world, ctx, e, draught);
  return true;
}

function suspendWalk(world: World, terrain: TerrainGraph, e: Entity): void {
  const resume = resumableOrder(world, terrain, e);
  if (resume !== null) {
    const origin = world.tryGet(e, AiOrder);
    const march = world.tryGet(e, PlayerOrder)?.march;
    const pending: QueuedUnitOrder = {
      ...resume,
      ...(origin === undefined ? {} : { aiOrder: { ...origin } }),
      ...(march === undefined ? {} : { march: { ...march } }),
      resumed: true,
    };
    const queue = world.tryMut(e, OrderQueue);
    const owner = ownerOf(world, e);
    if (queue !== undefined) queue.orders.unshift(pending);
    else if (owner !== undefined) world.add(e, OrderQueue, { orders: [pending], owner });
  }
  world.remove(e, AiOrder);
  world.remove(e, PlayerOrder);
  world.remove(e, ErectSignpostOrder);
  world.remove(e, OpenChestOrder);
  world.remove(e, ClaimAnimalOrder);
  clearNavState(world, e);
}

/** The command that starts `e`'s walking order over again, or null for a leg of a sweep or a patrol, which
 *  order their next leg themselves. */
function resumableOrder(world: World, terrain: TerrainGraph, e: Entity): QueueableOrderCommand | null {
  if (world.has(e, ExploreOrder) || world.has(e, RouteMarch)) return null;
  const chest = world.tryGet(e, OpenChestOrder);
  if (chest !== undefined) return { kind: 'openChest', entity: e, chest: chest.chest };
  const claim = world.tryGet(e, ClaimAnimalOrder);
  if (claim !== undefined) return { kind: 'claimAnimal', entity: e, animal: claim.animal };
  const signpost = world.tryGet(e, ErectSignpostOrder);
  if (signpost !== undefined) {
    const at = terrain.coordsOf(signpost.goal);
    return { kind: 'placeSignpost', entity: e, x: at.x, y: at.y };
  }
  const march = world.tryGet(e, PlayerOrder)?.attackMove;
  // Routing may have re-aimed the walk beside a unit standing on the ordered node.
  const goal = march?.goal ?? world.tryGet(e, StandIn)?.goal ?? world.tryGet(e, MoveGoal)?.cell;
  if (goal === undefined) return null;
  const at = terrain.coordsOf(goal);
  return { kind: march === undefined ? 'moveUnit' : 'attackMoveUnit', entity: e, x: at.x, y: at.y };
}

/**
 * Note that hungry `e`, or one the player ordered to eat, got no meal, so its work or the fight it was
 * called out of has it back for {@link MEAL_BREAK_RETRY_TICKS} before hunger asks again.
 */
export function noteMealUnserved(world: World, ctx: SystemContext, e: Entity): void {
  const retry = world.tryGet(e, MealBreakRetry);
  if (retry !== undefined && ctx.tick < retry.retryAt) return;
  world.add(e, MealBreakRetry, { retryAt: ctx.tick + MEAL_BREAK_RETRY_TICKS });
}

/** End `e`'s meal break, its orders resuming next tick. One that left it hungry, with nothing in reach
 *  to eat, holds off the next break for {@link MEAL_BREAK_RETRY_TICKS}. */
export function endMealBreak(world: World, ctx: SystemContext, e: Entity): void {
  world.remove(e, MealBreak);
  if (needLevel(world.get(e, SettlerNeeds), 'hunger', ctx.tick) >= NEED_DRIVE_THRESHOLD) {
    world.add(e, MealBreakRetry, { retryAt: ctx.tick + MEAL_BREAK_RETRY_TICKS });
  }
}
