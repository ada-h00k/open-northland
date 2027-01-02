import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { hasMissionBehaviour, isScriptedEconomySeat, NoRegeneration } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { isFighter, isHero } from '../../../readviews/index.js';
import { homeSettlers } from '../../home-roster.js';

/**
 * Enlist the seat's fighters as the scripted handler's soldiers. Original behavior: every soldier under the
 * player's control (`MISSIONS.md`, behaviour bit 5) gets the hold stance and a cleared regenerate-in-world
 * flag. Only the flag is issued here, so a listed man never walks off to eat or sleep and the seat's minute
 * refill fills his bars.
 *
 * Approximation: the stance stays at the fighter default, since this build has none that fires without
 * moving. The men of a seat whose economy the computer player runs get no refill, so the flag is lifted from
 * them.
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
