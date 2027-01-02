import {
  anyoneInside,
  leaveSeatForMeal,
  MealBreakRetry,
  needsEnabled,
  ownerOf,
  SettlerNeeds,
  Vehicle,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import type { HalfCellNode } from '../../nav/halfcell.js';
import type { TerrainGraph } from '../../nav/terrain/index.js';
import { BattleFront } from '../conflict/battle-alert.js';
import type { System, SystemContext } from '../context.js';
import { vehicleAnchor } from '../footprint/index.js';
import {
  carriesNeeds,
  drinkPressingDraughtsUnseen,
  NEED_CRITICAL_THRESHOLD,
  NEED_DRIVE_THRESHOLD,
  needLevel,
} from '../lifecycle/needs/index.js';
import {
  MEAL_BREAK_RETRY_TICKS,
  mayLeaveForMeal,
  noteMealUnserved,
  startMealBreak,
} from '../orders/meal-break.js';
import { isSiegeVehicle } from '../readviews/vehicles.js';
import { chooseMeal, collectTargets } from '../settlers/targets/index.js';
import { navigationLimitFrom, rankFromSpot } from '../signposts/index.js';
import { collectSupplyTally } from '../stores/index.js';
import { landingOf, landRider } from './crew.js';
import { holdOrderForCrew } from './held-orders.js';
import { type VehicleWorkFilter, vehiclesAtWork } from './registry.js';

/** How often each man inside a siege engine is asked about his hunger, phased by his id. */
const CREW_CHECK_TICKS = TICKS_PER_SECOND;

/** The siege engines with someone inside, but one on a ship or loading into it, which takes the whole crew. */
const mannedSiegeEngine: VehicleWorkFilter = (content, state) => {
  if (state.carrier !== null) return false;
  const type = contentIndex(content).vehicles.get(state.vehicleType);
  return type !== undefined && isSiegeVehicle(type) && anyoneInside(state);
};

/**
 * The meals of a siege engine's crew (named addition, not taken from the original). A hungry man inside
 * first uses what he carries; at the level where hunger takes a soldier off his orders on foot he steps out
 * on a meal break, one man at a time, keeping his seat, and the rider rung brings him back once he has
 * eaten. A man still aboard takes command and drives on; with nobody left inside the engine stops and holds
 * its order for the man's return ({@link holdOrderForCrew}).
 */
export const siegeCrewMealsSystem: System = (world, ctx) => {
  const { terrain } = ctx;
  if (terrain === undefined || !needsEnabled(world)) return;
  let front: BattleFront | undefined;
  for (const vehicle of vehiclesAtWork(world, ctx.content, mannedSiegeEngine)) {
    const crew = world.get(vehicle, Vehicle).passengers;
    for (let i = 0; i < crew.length; i++) {
      const seat = crew[i];
      if (seat?.inside !== true || (ctx.tick + seat.entity) % CREW_CHECK_TICKS !== 0) continue;
      const needs = world.tryGet(seat.entity, SettlerNeeds);
      if (needs === undefined || needLevel(needs, 'hunger', ctx.tick) < NEED_DRIVE_THRESHOLD) continue;
      if (!carriesNeeds(world, ctx.content, seat.entity)) continue;
      front ??= new BattleFront(world, ctx);
      serveCrewman(world, ctx, terrain, front, vehicle, seat.entity);
    }
  }
};

function serveCrewman(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  front: BattleFront,
  vehicle: Entity,
  e: Entity,
): void {
  const at = vehicleAnchor(world, vehicle);
  if (at === null) return;
  drinkPressingDraughtsUnseen(world, ctx, front, e, at);
  const hunger = needLevel(world.get(e, SettlerNeeds), 'hunger', ctx.tick);
  if (hunger < NEED_CRITICAL_THRESHOLD) return;
  // The second man eats once the first is back.
  if (world.get(vehicle, Vehicle).passengers.some((seat) => seat?.away === true)) return;
  if (!mayLeaveForMeal(world, ctx, e)) return;
  const landing = landingOf(world, ctx, vehicle);
  if (landing === null) return;
  // The battle keeps him in his seat until the hunger costs him hitpoints.
  const owner = ownerOf(world, e);
  if (hunger < ONE && owner !== undefined && front.holdsRestAt(e, owner, landing)) {
    world.add(e, MealBreakRetry, { retryAt: ctx.tick + MEAL_BREAK_RETRY_TICKS });
    return;
  }
  if (!mealInReach(world, ctx, terrain, e, landing)) {
    noteMealUnserved(world, ctx, e);
    return;
  }
  landRider(world, ctx, e, landing);
  leaveSeatForMeal(world, vehicle, e);
  startMealBreak(world, e);
  if (!anyoneInside(world.get(vehicle, Vehicle))) holdOrderForCrew(world, vehicle);
}

/** Whether the hunger rung would find `e` a meal from `at`. Walks the food in reach, so it is asked last and
 *  once per {@link MEAL_BREAK_RETRY_TICKS}. */
function mealInReach(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  e: Entity,
  at: HalfCellNode,
): boolean {
  const here = terrain.nodeAtClamped(at.hx, at.hy);
  const limit = navigationLimitFrom(world, ctx.content, terrain, e, at.hx, at.hy);
  const targets = collectTargets(world, ctx, terrain);
  const supply = collectSupplyTally(world);
  const rank = rankFromSpot(limit, here);
  return chooseMeal(targets, world, ctx, supply, terrain, here, rank, e, limit ?? undefined) !== null;
}
