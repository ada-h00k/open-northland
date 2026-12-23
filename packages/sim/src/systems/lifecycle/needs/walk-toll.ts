import { Settler, SettlerNeeds, WalkToll } from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isFighter, soldierWalkDrainPctOf } from '../../readviews/index.js';
import { drainsBody, mutNeeds, owesSteps } from './levels.js';

// What walking takes off a walker's bars. Every reader of the bars hears a write to them, so a step only
// adds to the walker's toll. The bars pay it with their next write (`mutNeeds`), and one is made for it
// once {@link TOLL_CHARGE_TICKS} have gathered and where a walk reaches its last stop. A walk dropped on
// the way leaves its toll to the next write.

/** Ticks of walking gathered before the bars are written for them, ten seconds: at the standard rate a
 *  quarter percent of a bar, and under one percent for a barefoot carrier. An approximation of a charge at
 *  every step. */
const TOLL_CHARGE_TICKS = 10 * TICKS_PER_SECOND;

const FULL_PCT = 100;

/** A hauled good doubles a barefoot step's hunger (`roughness << 1`). */
const CARRYING_HUNGER_FACTOR = 2;

/** Add a departing leg of `legTicks` to `e`'s toll: it takes hunger and fatigue on top of the drain over
 *  time (`walkLegRise`). Our rule. Riders and passengers walk no leg. */
export function walkLeg(world: World, ctx: SystemContext, e: Entity, legTicks: number): void {
  const toll = openToll(world, ctx, e);
  if (toll === undefined) return;
  toll.ticks += legTicks;
  if (toll.ticks >= TOLL_CHARGE_TICKS) mutNeeds(world, e, ctx.tick);
}

/**
 * Add a barefoot step's hunger to `e`'s toll, at departure or terminal arrival: without live boots, the
 * walker's food bar loses `roughness` reserve units, twice as many while hauling a good. The shoes' other
 * promise in the manual ("uses up less energy"). Original behavior: on reaching a new map position, a spent
 * or absent shoe condition sends `roughness << carrying` off the food field instead of the pair, on the same
 * 10000-unit bar the level table names, for an adult whose needs are not frozen. The sim also spares heroes
 * and tribes without trades, beyond the original's age and script gates, and a walker whose carried good
 * holds his hunger. A fighter's nation `soldierWalkDrainPct` scales it as it scales the walking leg.
 */
export function walkBarefootStep(
  world: World,
  ctx: SystemContext,
  e: Entity,
  roughness: number,
  carrying: boolean,
): void {
  if (roughness === 0) return;
  const toll = openToll(world, ctx, e);
  if (toll === undefined) return;
  const units = carrying ? roughness * CARRYING_HUNGER_FACTOR : roughness;
  toll.barefootUnits += Math.trunc((units * toll.keptPct) / FULL_PCT);
}

/** `e`'s toll for a step to add to, or undefined for a walker whose hunger and fatigue stand still. */
function openToll(
  world: World,
  ctx: SystemContext,
  e: Entity,
): NonNullable<(typeof WalkToll)['__value']> | undefined {
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined || !drainsBody(needs.drain)) return undefined;
  if (!world.has(e, WalkToll)) world.add(e, WalkToll, { ticks: 0, barefootUnits: 0, keptPct: FULL_PCT });
  const toll = world.mutUnseen(e, WalkToll);
  if (!owesSteps(toll)) toll.keptPct = walkingDrainPct(world, ctx, e);
  return toll;
}

/** The percent of a walk's hunger and fatigue `e` loses: his nation's `soldierWalkDrainPct` for a
 *  fighter, else the whole. */
function walkingDrainPct(world: World, ctx: SystemContext, e: Entity): number {
  if (!isFighter(world, ctx.content, e)) return FULL_PCT;
  return soldierWalkDrainPctOf(ctx.content, world.get(e, Settler).tribe);
}

/** Pay for the steps of a walk that reached its last stop. */
export function payWalkEnd(world: World, ctx: SystemContext, e: Entity): void {
  const toll = world.tryGet(e, WalkToll);
  if (toll !== undefined && owesSteps(toll)) mutNeeds(world, e, ctx.tick);
}
