import type { HouseGame } from '@open-northland/data';
import {
  Building,
  JobAssignment,
  Position,
  Resting,
  Settler,
  Stockpile,
  UnderConstruction,
} from '../../components/index.js';
import { contentIndex } from '../../core/content-index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import { isHunterJob } from '../readviews/index.js';
import { mergedRecipeOf } from '../stores/index.js';
import { batchWorkedBy } from './production/assignments.js';

// A hunters' house (our rule): its hunters bring a kill home whole and dress it inside, as craftsmen work
// a recipe. The game its ground draws is `../wildlife/house-game`.

/** The game a finished `house` draws, or undefined for any other house. */
export function finishedHouseGame(world: World, ctx: ContentContext, house: Entity): HouseGame | undefined {
  const building = world.tryGet(house, Building);
  if (building === undefined || building.built < ONE) return undefined;
  const game = contentIndex(ctx.content).buildings.get(building.buildingType)?.game;
  if (game === undefined || world.has(house, UnderConstruction) || !world.has(house, Position))
    return undefined;
  return game;
}

/** The finished hunters' house hunter `e` is posted at, or null for a hunter who plucks his kills where
 *  they fall. */
export function hunterHouseOf(world: World, ctx: ContentContext, e: Entity): Entity | null {
  const house = world.tryGet(e, JobAssignment)?.workplace;
  if (house === undefined || finishedHouseGame(world, ctx, house) === undefined) return null;
  return isHunterJob(ctx.content, world.tryGet(e, Settler)?.jobType ?? null) ? house : null;
}

/** Whether his house keeps hunter `e` from new prey: he is still indoors, a body waits there to be dressed,
 *  or one lies on the table for him. */
export function houseHoldsHunter(world: World, ctx: SystemContext, e: Entity): boolean {
  const house = hunterHouseOf(world, ctx, e);
  if (house === null) return false;
  return world.has(e, Resting) || houseHoldsBody(world, ctx, house, e);
}

/** Whether `house` holds a body for its hunter `e` to dress, on its shelf or on the table. */
export function houseHoldsBody(world: World, ctx: SystemContext, house: Entity, e: Entity): boolean {
  return gameWaitsAt(world, ctx, house) || batchWorkedBy(world, ctx, house, e, ctx.tick) !== undefined;
}

/** Whether the shelf of `house` holds the game of a whole batch, its wares' room aside. A match rule can make
 *  a batch take several bodies, and until they are there the hunt goes on. */
export function gameWaitsAt(world: World, ctx: SystemContext, house: Entity): boolean {
  if (finishedHouseGame(world, ctx, house) === undefined) return false;
  const inputs = mergedRecipeOf(world, ctx, house)?.inputs ?? [];
  const stock = world.tryGet(house, Stockpile)?.amounts;
  return inputs.length > 0 && inputs.every((input) => (stock?.get(input.goodType) ?? 0) >= input.amount);
}

/**
 * How much of the house's game a body of `plucks` goods makes: one, and for a body worth several times what
 * the recipe dresses out of one, that many, so a bear is not worth a deer.
 */
export function wholeBodyUnits(world: World, ctx: SystemContext, house: Entity, plucks: number): number {
  let dressed = 0;
  for (const output of mergedRecipeOf(world, ctx, house)?.outputs ?? []) dressed += output.amount;
  return dressed === 0 ? 1 : Math.max(1, Math.floor(plucks / dressed));
}
