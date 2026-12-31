import { needsEnabled } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { NEED_DRIVE_THRESHOLD } from '../../lifecycle/needs/index.js';
import type { Share } from '../difficulty.js';
import { hungerOf } from '../sea-ships.js';

// A soldier left to himself eats once his food bar is four fifths empty, wherever he is by then, so an army that
// sets out hungry breaks up on the way.

/** Whether `e` is too hungry to be sent out: he would turn off to eat before he got anywhere. */
export function tooHungry(world: World, ctx: SystemContext, e: Entity): boolean {
  return needsEnabled(world) && hungerOf(world, ctx, e) >= NEED_DRIVE_THRESHOLD;
}

/** The share of a band past the hunger that sends an idle man to eat at which it starves (authored). They have eaten
 *  what they carried, and would leave it one by one within a minute. */
const STARVING_SHARE: Share = { num: 1, den: 2 };

/** Whether hunger beats the band of `men` in the field ({@link STARVING_SHARE}): a player calls it home then. */
export function bandStarves(world: World, ctx: SystemContext, men: readonly Entity[]): boolean {
  let hungry = 0;
  for (const e of men) if (tooHungry(world, ctx, e)) hungry++;
  return hungry > 0 && hungry * STARVING_SHARE.den >= men.length * STARVING_SHARE.num;
}
