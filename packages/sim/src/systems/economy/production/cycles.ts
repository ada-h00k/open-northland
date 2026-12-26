import type { Recipe } from '@open-northland/data';
import {
  actionPacePct,
  Building,
  consumeGoods,
  ownerOf,
  Production,
  type ProductionCycle,
  pacedTicks,
  recordBuildingOutput,
  recordGoods,
  Settler,
  STANDARD_RULE_FACTOR,
  Stockpile,
  setStockAmount,
  spendProductionCount,
} from '../../../components/index.js';
import { ONE } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import {
  birthHerdAnimal,
  herdRoom,
  mixedHerdOf,
  speciesHerdOf,
  speciesTendedBy,
} from '../../livestock/index.js';
import { operatorRecipeEnabled, workplaceRecipeEnabled } from '../../progression/index.js';
import { livestockTribeOfGood, vehicleHouseOfGood } from '../../readviews/index.js';
import { countFoodUse } from '../../statistics/food.js';
import { recipesByProductOf, stockCapacity } from '../../stores/index.js';
import { batchPlays } from '../work-slowdown.js';
import { addStormCharge, chargedBy, stormChargeOf } from './storm-charge.js';

/** The herd the original breeds from: exactly two grown animals of the species, no more and no fewer
 *  in the original. A third adult is slaughtered instead. */
export const BREEDING_PAIR = 2;

const PERCENT = 100;

/**
 * How many more cycles of `recipe`'s product the workplace could start right now, beyond the same-product
 * batches already in flight. Reserving output room at start is the capacity enforcement: a cycle that could
 * not deposit is never started, so the stockpile never overflows. In-flight batches are counted by product
 * key, so an authored multi-output recipe reserves only under its product - a simplification; pipeline
 * recipes are single-output. Does not check `built >= ONE` or worker presence.
 */
export function startableCycleCount(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipe: Recipe,
): number {
  if (isYardBuilt(ctx, recipe)) return 0;
  if (!workplaceRecipeEnabled(world, ctx, building, recipe)) return 0;
  // Both halves are already >= 0, so the combined count needs no further clamp.
  const cycles = Math.min(
    inputStockForCycles(world, building, recipe),
    outputRoomForCycles(world, ctx, building, recipe),
  );
  if (cycles <= 0) return cycles;
  return Math.min(cycles, breedableCycles(world, ctx, building, recipe));
}

/**
 * How many cycles of `recipe` the herd allows: every one for an ordinary recipe, none unless the farm
 * holds exactly the {@link BREEDING_PAIR} of the species it breeds, and then only as many calves as
 * {@link herdRoom} gives that species.
 */
function breedableCycles(world: World, ctx: SystemContext, building: Entity, recipe: Recipe): number {
  const species = recipe.outputs[0]?.goodType;
  if (species === undefined || livestockTribeOfGood(ctx.content, species) === null) {
    return Number.POSITIVE_INFINITY;
  }
  if (speciesHerdOf(world, ctx, building, species).adults !== BREEDING_PAIR) return 0;
  return Math.max(0, herdRoom(world, ctx, building, species));
}

/** A recipe whose product is a vehicle good: the workshop's worker raises a yard site for it instead of
 *  running a cycle (`systems/settlers/drives/economy/vehicle-yard`), so no cycle of it ever starts. */
export function isYardBuilt(ctx: SystemContext, recipe: Recipe): boolean {
  const product = recipe.outputs[0]?.goodType;
  return product !== undefined && vehicleHouseOfGood(ctx.content, product) !== undefined;
}

/** How many cycles of `recipe` the stocked INPUTS cover - the input half of {@link startableCycleCount}. */
function inputStockForCycles(world: World, building: Entity, recipe: Recipe): number {
  const stock = world.get(building, Stockpile).amounts;
  let cycles = Number.POSITIVE_INFINITY;
  const inputs = recipe.inputs;
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    if (input === undefined) continue;
    cycles = Math.min(cycles, Math.floor((stock.get(input.goodType) ?? 0) / input.amount));
  }
  return cycles;
}

/**
 * How many more cycles of `recipe`'s product the workplace has shelf room for - the output-capacity half
 * of {@link startableCycleCount}, read without the input-stock and tech gates.
 */
export function outputRoomForCycles(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipe: Recipe,
): number {
  const inFlight = cyclesInFlight(world, building, recipe);
  let room = Number.POSITIVE_INFINITY;
  const outputs = recipe.outputs;
  for (let i = 0; i < outputs.length; i++) {
    const output = outputs[i];
    if (output === undefined) continue;
    room = Math.min(room, shelfRoomForCycles(world, ctx, building, output, inFlight));
  }
  return Math.max(0, room);
}

/** How many batches of `recipe`'s product grind at the workplace now. */
function cyclesInFlight(world: World, building: Entity, recipe: Recipe): number {
  const product = recipe.outputs[0]?.goodType;
  const cycles = world.tryGet(building, Production)?.cycles;
  let inFlight = 0;
  if (cycles !== undefined && product !== undefined) {
    for (let i = 0; i < cycles.length; i++) if (cycles[i]?.goodType === product) inFlight++;
  }
  return inFlight;
}

/** The batches one `output`'s shelf has room for, past the `inFlight` ones that each still owe a deposit. */
function shelfRoomForCycles(
  world: World,
  ctx: SystemContext,
  building: Entity,
  output: Recipe['outputs'][number],
  inFlight: number,
): number {
  const charge = chargedBy(world, ctx, building, output.goodType);
  // A charge takes the batch that fills it even when a part of that batch is lost, so it never stops short.
  if (charge !== undefined)
    return Math.ceil((charge.chargeFull - stormChargeOf(world, building)) / output.amount) - inFlight;
  const have = world.get(building, Stockpile).amounts.get(output.goodType) ?? 0;
  const capacity = stockCapacity(world, ctx, building, output.goodType);
  return Math.floor((capacity - have) / output.amount) - inFlight;
}

/** How many units of `output` have to leave its shelf before one more batch of `recipe` fits on it, past the ones in
 *  flight. */
export function unitsInWayOfCycle(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipe: Recipe,
  { goodType, amount }: Recipe['outputs'][number],
): number {
  const have = world.get(building, Stockpile).amounts.get(goodType) ?? 0;
  const owed = amount * (cyclesInFlight(world, building, recipe) + 1);
  return Math.max(0, have + owed - stockCapacity(world, ctx, building, goodType));
}

/**
 * The stocked output goods whose full shelves stopped this workplace, every full one of a blocked recipe, or
 * none when it can still start any cycle. Only a unit physically leaving frees a slot, so these are the goods an
 * unblocking haul may carry. Recipe iteration follows the type's fixed content order, so the list is
 * canonical.
 */
export function shelfBlockedOutputs(world: World, ctx: SystemContext, building: Entity): readonly number[] {
  const b = world.tryGet(building, Building);
  if (b === undefined || b.built < ONE) return NO_GOODS;
  const recipes = recipesByProductOf(world, ctx, building);
  if (recipes === undefined) return NO_GOODS;
  const stock = world.get(building, Stockpile).amounts;
  let blocked: number[] | null = null;
  for (const recipe of recipes.values()) {
    if (isYardBuilt(ctx, recipe)) continue; // built on a yard, never shelved
    if (!workplaceRecipeEnabled(world, ctx, building, recipe)) continue; // locked: shipping a unit would not help
    if (inputStockForCycles(world, building, recipe) < 1) continue; // starved: the fetch rung owns this one
    if (outputRoomForCycles(world, ctx, building, recipe) > 0) return NO_GOODS;
    const inFlight = cyclesInFlight(world, building, recipe);
    for (const output of recipe.outputs) {
      if ((stock.get(output.goodType) ?? 0) <= 0) continue; // nothing a haul could carry out
      if (shelfRoomForCycles(world, ctx, building, output, inFlight) > 0) continue;
      blocked ??= [];
      blocked.push(output.goodType);
    }
  }
  return blocked ?? NO_GOODS;
}

const NO_GOODS: readonly number[] = [];

/** Whether a workplace may begin another cycle of `recipe`'s product now. */
export function canStartCycle(world: World, ctx: SystemContext, building: Entity, recipe: Recipe): boolean {
  return startableCycleCount(world, ctx, building, recipe) > 0;
}

/** Keep a partially stocked input for the next open recipe until its remaining units arrive. */
export function waitingForRecipeInput(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipe: Recipe,
): boolean {
  const stock = world.get(building, Stockpile).amounts;
  return (
    workplaceRecipeEnabled(world, ctx, building, recipe) &&
    outputRoomForCycles(world, ctx, building, recipe) > 0 &&
    recipe.inputs.some((input) => {
      const have = stock.get(input.goodType) ?? 0;
      return have > 0 && have < input.amount;
    })
  );
}

/** Whether `building`'s stock plus the units `inbound` counts on their way cover one cycle of `recipe`. */
export function cycleCoveredWith(
  world: World,
  building: Entity,
  recipe: Recipe,
  inbound: (goodType: number) => number,
): boolean {
  const stock = world.get(building, Stockpile).amounts;
  return recipe.inputs.every((input) => {
    const have = stock.get(input.goodType) ?? 0;
    return have >= input.amount || have + inbound(input.goodType) >= input.amount;
  });
}

/** Whether any product of `recipes` could start a cycle now (the ProductionSystem's dormancy gate). */
export function anyCycleStartable(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipes: ReadonlyMap<number, Recipe>,
): boolean {
  for (const recipe of recipes.values()) {
    if (canStartCycle(world, ctx, building, recipe)) return true;
  }
  return false;
}

/** Consume `recipe`'s inputs and append `operator`'s batch, `craftTicks` long at the full pace and run at
 *  the operator's own, played as many times as the work slowdown asks; the caller has verified
 *  {@link canStartCycle}. The ticks are clamped to the `>= 1` {@link ProductionCycle} requires. */
export function beginCycle(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipe: Recipe,
  goodType: number,
  craftTicks: number,
  operator: Entity | null,
): void {
  consumeGoods(world, building, recipe.inputs);
  const owner = ownerOf(world, building);
  for (const input of recipe.inputs) {
    recordGoods(world, owner, 'goodsConsumed', input.goodType, input.amount);
    countFoodUse(world, ctx.content, owner, 'crafting', input.goodType, input.amount);
  }
  const clipTicks = Math.max(1, craftTicks);
  const duration =
    operator === null ? clipTicks : pacedTicks(clipTicks, actionPacePct(world, operator, 'work'));
  const cycle: ProductionCycle = {
    elapsed: 0,
    startedAt: undefined,
    duration,
    goodType,
    operator,
  };
  if (duration !== clipTicks) cycle.clipTicks = clipTicks;
  const plays = batchPlays(world);
  if (plays !== STANDARD_RULE_FACTOR) cycle.plays = plays;
  const prod = world.tryMut(building, Production);
  if (prod === undefined) world.add(building, Production, { cycles: [cycle] });
  else prod.cycles.push(cycle);
}

/** Start one cycle of the first startable product in content order - the unstaffed-by-design path, with
 *  no operator whose rotation could be consulted or whose clip could time the batch. */
export function startFirstStartable(
  world: World,
  ctx: SystemContext,
  building: Entity,
  recipes: ReadonlyMap<number, Recipe>,
): void {
  for (const [good, recipe] of recipes) {
    if (!canStartCycle(world, ctx, building, recipe)) continue;
    beginCycle(world, ctx, building, recipe, good, recipe.ticks, null);
    return;
  }
}

function bearCalf(world: World, ctx: SystemContext, farm: Entity, species: number): void {
  if (birthHerdAnimal(world, ctx, farm, species) === null) return;
  recordGoods(world, ownerOf(world, farm), 'goodsProduced', species, 1);
  recordBuildingOutput(world, farm, ctx.tick, species, 1);
  ctx.events.emit({ kind: 'goodProduced', building: farm, goodType: species, amount: 1 });
}

/**
 * Bear the young one feeding gives beside `cycle`'s own: none, unless its breeder's nation keeps a mixed herd
 * ({@link mixedHerdOf}). Then every other species he tends and has unlocked that holds its pair and has room
 * takes the next chance of the nation's list, starting past the fed species in recipe order, so the turn of
 * the feeding decides which species stands first. A calf spends a unit of the species' finite production
 * count as a started cycle does.
 */
function bearAlong(
  world: World,
  ctx: SystemContext,
  farm: Entity,
  cycle: ProductionCycle,
  recipes: ReadonlyMap<number, Recipe> | undefined,
): void {
  const breeder = cycle.operator;
  if (breeder === null || recipes === undefined || !world.isAlive(breeder)) return;
  const tribe = world.tryGet(breeder, Settler)?.tribe;
  const mixed = tribe === undefined ? undefined : mixedHerdOf(ctx, tribe);
  if (mixed === undefined) return;
  const tended = speciesTendedBy(world, ctx, breeder, ownerOf(world, farm), recipes);
  const fed = tended.indexOf(cycle.goodType);
  let place = 0;
  for (const species of [...tended.slice(fed + 1), ...tended.slice(0, Math.max(fed, 0))]) {
    const recipe = recipes.get(species);
    if (recipe === undefined || !operatorRecipeEnabled(world, ctx, farm, breeder, recipe)) continue;
    if (speciesHerdOf(world, ctx, farm, species).adults !== BREEDING_PAIR) continue;
    if (herdRoom(world, ctx, farm, species) <= 0) continue;
    const chancePct = mixed.alongPct[place] ?? 0;
    place += 1;
    if (ctx.rng.int(PERCENT) >= chancePct) continue;
    bearCalf(world, ctx, farm, species);
    spendProductionCount(world, breeder, species, 1);
  }
}

/** What a finished cycle of `goodType` yields: its recipe's outputs, or one unit of the product when a
 *  content rebase removed the recipe mid-cycle. */
export function cycleOutputs(
  recipes: ReadonlyMap<number, Recipe> | undefined,
  goodType: number,
): Recipe['outputs'] {
  return recipes?.get(goodType)?.outputs ?? [{ goodType, amount: 1 }];
}

/**
 * Deposit a completed cycle's product into the workplace's stockpile, or its sandstorm's charge, and emit
 * `goodProduced` per output.
 * Capacity is not re-checked: the room was reserved at cycle start and production is the only writer of a
 * workplace's own outputs.
 */
export function depositCycleOutput(
  world: World,
  ctx: SystemContext,
  building: Entity,
  cycle: ProductionCycle,
  recipes: ReadonlyMap<number, Recipe> | undefined,
): void {
  // A breeding cycle's product is an animal, not a unit on a shelf: it joins the herd, which the species
  // row counts by itself.
  if (livestockTribeOfGood(ctx.content, cycle.goodType) !== null) {
    bearCalf(world, ctx, building, cycle.goodType);
    bearAlong(world, ctx, building, cycle, recipes);
    return;
  }
  const stock = world.get(building, Stockpile).amounts;
  const owner = ownerOf(world, building);
  for (const output of cycleOutputs(recipes, cycle.goodType)) {
    const charge = chargedBy(world, ctx, building, output.goodType);
    let made = output.amount;
    if (charge !== undefined) {
      made = addStormCharge(world, building, charge, output.amount);
      if (made === 0) continue;
    } else {
      const have = stock.get(output.goodType) ?? 0;
      setStockAmount(world, building, output.goodType, have + made);
    }
    recordGoods(world, owner, 'goodsProduced', output.goodType, made);
    recordBuildingOutput(world, building, ctx.tick, output.goodType, made);
    ctx.events.emit({ kind: 'goodProduced', building, goodType: output.goodType, amount: made });
  }
}
