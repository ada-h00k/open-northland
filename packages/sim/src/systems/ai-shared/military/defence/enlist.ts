import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { hasMissionBehaviour, isScriptedEconomySeat, NoRegeneration } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { isFighter, isHero } from '../../../readviews/index.js';
import { homeSettlers } from '../../home-roster.js';

/**
 * Enlist the seat's fighters as the scripted handler's soldiers. Original behavior: the handler
 * lists every soldier of the seat that mans no workhouse, rides no vehicle and stands within the
 * player's control (`MISSIONS.md`, behaviour bit 5), and a man joining the list gets two commands,
 * the hold stance and a cleared regenerate-in-world flag. Only the flag is issued here: a listed man
 * never walks off to eat or sleep, so a garrison stays where its map or its orders put it, and his bars
 * fall to the seat's minute refill instead. The flag is written over a tower's garrison too, since
 * this build's posting order re-idles the man as his own trade and lifts it, where the original's
 * flag outlives the walk into the tower. The stance is left at the fighter default (approximation:
 * the original's hold stance fires at what enters the weapon's reach without moving, which this
 * build's stances do not model).
 *
 * The men of a seat whose economy the computer player runs get no refill, so the flag is lifted from them,
 * one a former player set included, and they look for food as a human's do.
 */
export function enlistOrders(world: World, ctx: SystemContext, player: number): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const refilled = isScriptedEconomySeat(world, player);
  const settlers = homeSettlers(world, ctx, player);
  for (let i = 0; i < settlers.length; i++) {
    const e = settlers[i];
    if (e === undefined) continue;
    // `setRegeneration` refuses a hero, so he would be ordered again on every turn.
    if (!isFighter(world, ctx.content, e) || isHero(world, e)) continue;
    if (world.has(e, NoRegeneration) === refilled) continue;
    if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE)) continue;
    commands.push({ kind: 'setRegeneration', entity: e, enabled: !refilled });
  }
  return commands;
}
