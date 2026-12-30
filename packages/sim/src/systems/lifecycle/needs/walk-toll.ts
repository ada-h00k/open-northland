import { ROAD_RESISTANCE } from '@open-northland/data';
import { Female, SettlerNeeds, STANDARD_RULE_PCT, WalkToll } from '../../../components/index.js';
import { TICKS_PER_MINUTE } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { DEFAULT_NODE_ROUGHNESS } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { bodyDrainPctAt, drainsBody, mutNeeds } from './levels.js';

// What walking takes off a walker's food on top of the time, and more of it barefoot. Every reader of the bars
// hears a write to them, so a step only adds to the walker's toll. The bars pay it with their next write
// (`mutNeeds`), and one is made for it once {@link TOLL_CHARGE} has gathered and where a walk reaches its last
// stop. A walk dropped on the way leaves its toll to the next write.

/** The toll gathered before the bars are written for it, a quarter percent of a bar: fifteen seconds shod, and
 *  six unladen over plain land barefoot. An approximation of a charge at every step. */
const TOLL_CHARGE = ((5 * TICKS_PER_MINUTE) / 2) * STANDARD_RULE_PCT;

/** What a minute of walking takes off a man's food bar on top of the time, in tenths of a percent, whatever he
 *  carries. Our balance. */
export const WALK_DRAIN_TENTHS_PER_MINUTE = 10;

/**
 * What a minute of walking barefoot takes off the food bar on top of {@link WALK_DRAIN_TENTHS_PER_MINUTE}, by
 * the ground walked and a load in hand. Our balance; the original charges `roughness << carrying` units a
 * node, a little more than this unladen and up to twice as much under a load.
 */
export const BAREFOOT_DRAIN_TENTHS_PER_MINUTE = {
  road: { empty: 10, laden: 15 },
  land: { empty: 15, laden: 20 },
  rough: { empty: 20, laden: 25 },
} as const;

/** The {@link BAREFOOT_DRAIN_TENTHS_PER_MINUTE} of a step over ground of `roughness`: anything past plain
 *  land, sand and snow among it, is rough. */
export function barefootDrainTenths(roughness: number, laden: boolean): number {
  const { road, land, rough } = BAREFOOT_DRAIN_TENTHS_PER_MINUTE;
  const ground = roughness <= ROAD_RESISTANCE ? road : roughness <= DEFAULT_NODE_ROUGHNESS ? land : rough;
  return laden ? ground.laden : ground.empty;
}

/**
 * Add a departing leg of `legTicks` to the toll of `e`: the walk's own drain at the match's needs rate and
 * under the relief running, as the drain of time, and the `barefootTenths` of a leg without boots
 * ({@link barefootDrainTenths}, 0 with them) past both, the shoes' other promise in the manual ("uses up less
 * energy"). Spared are women, who wear none and lose as much walking as standing (owner ruling), and beyond the
 * original's age and script gates heroes, tribes without trades and a walker whose carried good holds his
 * hunger. Riders and passengers walk no leg.
 */
export function walkLeg(
  world: World,
  ctx: SystemContext,
  e: Entity,
  legTicks: number,
  barefootTenths: number,
): void {
  const needs = world.tryGet(e, SettlerNeeds);
  if (needs === undefined || !drainsBody(needs.drain) || world.has(e, Female)) return;
  if (!world.has(e, WalkToll)) world.add(e, WalkToll, { owed: 0 });
  const toll = world.mutUnseen(e, WalkToll);
  const walkPct = bodyDrainPctAt(needs, ctx.tick);
  toll.owed += legTicks * (WALK_DRAIN_TENTHS_PER_MINUTE * walkPct + barefootTenths * STANDARD_RULE_PCT);
  if (toll.owed >= TOLL_CHARGE) mutNeeds(world, e, ctx.tick);
}

/** Pay for the steps of a walk that reached its last stop. */
export function payWalkEnd(world: World, ctx: SystemContext, e: Entity): void {
  if ((world.tryGet(e, WalkToll)?.owed ?? 0) > 0) mutNeeds(world, e, ctx.tick);
}
