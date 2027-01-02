import { Hiding } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { ambushOf } from '../../equipment/index.js';

// The first blow of a man a good hid (`hiding.ts`), our rule: raised once each time he hides.

/** The percent of its damage a blow `e` begins now deals as his first out of hiding, undefined for any other.
 *  A bow or a crossbow (`drawn`) has to begin in hiding; a hand-to-hand blow and a throw may follow it. */
export function ambushPctOf(world: World, ctx: SystemContext, e: Entity, drawn: boolean): number | undefined {
  const hiding = world.tryGet(e, Hiding);
  if (hiding === undefined) return undefined;
  const { seenBy, ambushUntil } = hiding;
  if (seenBy === undefined && (drawn || ambushUntil === undefined || ctx.tick > ambushUntil))
    return undefined;
  return ambushOf(world, ctx.content, e)?.damagePct;
}

/** How near (map points) an enemy has to come before the hidden `e` starts a fight with `weapon` on his own, so
 *  that his first blow still comes from hiding; undefined for one who does not hide. Our rule. */
export function ambushReachOf(
  world: World,
  ctx: SystemContext,
  e: Entity,
  weapon: { readonly maxRange: number },
  drawn: boolean,
): number | undefined {
  if (world.tryGet(e, Hiding)?.seenBy === undefined) return undefined;
  const ambush = ambushOf(world, ctx.content, e);
  if (ambush === undefined) return undefined;
  return drawn ? weapon.maxRange : Math.max(ambush.springsWithin, weapon.maxRange);
}

/** The raise `begun` ({@link ambushPctOf}) of a blow of `e` that lands now, a shot's or a throw's as it is
 *  loosed: undefined when an earlier one has taken it, and this one leaves none to the next. */
export function takeAmbush(world: World, e: Entity, begun: number | undefined): number | undefined {
  const hiding = world.tryGet(e, Hiding);
  if (hiding === undefined || (hiding.seenBy === undefined && hiding.ambushUntil === undefined)) {
    return undefined;
  }
  const spent = world.mut(e, Hiding);
  spent.stillSince = undefined;
  spent.seenBy = undefined;
  spent.ambushUntil = undefined;
  spent.rushPacePct = undefined;
  return begun;
}
