import { WalkSlow } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';

/** Lift each slow on the tick it ends. Work scales with the slowed bodies. */
export function walkSlowSystem(world: World, ctx: SystemContext): void {
  for (const e of world.query(WalkSlow)) {
    if (world.get(e, WalkSlow).until <= ctx.tick) world.remove(e, WalkSlow);
  }
}
