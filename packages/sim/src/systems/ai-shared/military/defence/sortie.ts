import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { MILITARY_MODE } from '../../../readviews/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { spokenFor } from '../errand.js';
import { stanceOrder } from '../stance.js';
import type { Raider } from './threat.js';

/** Throw the idle men at `raider`: an attack-move onto the node he stands on, so they cut down what they meet
 *  on the way and keep fighting there. Men still walking out an earlier order are left to it; the next
 *  decision picks up those who arrive. */
export function sortieOrders(
  world: World,
  terrain: TerrainGraph,
  free: readonly Entity[],
  raider: Raider,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const goal = terrain.nodeAtClamped(raider.x, raider.y);
  const reachable = terrain.componentOf(goal);
  for (const e of free) {
    if (terrain.componentOf(entityNode(world, terrain, e)) !== reachable) continue;
    if (spokenFor(world, e)) continue;
    // ATTACK before the walk, like a march order: a man sent home on DEFEND would blinker himself down to
    // the hold radius of wherever the run ended.
    commands.push(...stanceOrder(world, e, MILITARY_MODE.ATTACK), {
      kind: 'attackMoveUnit',
      entity: e,
      x: raider.x,
      y: raider.y,
    });
  }
  return commands;
}
