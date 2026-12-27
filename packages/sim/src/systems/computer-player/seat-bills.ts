import { playerPlacementTribes } from '../../components/index.js';
import type { BillsByType } from '../../core/content-index/construction.js';
import type { World } from '../../ecs/world.js';
import type { ContentContext } from '../context.js';
import { nationBillsOf } from '../stores/index.js';

/** What each building type costs `player` from scratch, as the nation the seat builds with builds it. A
 *  standing building is priced by its own house instead (`houseBillOf`, `upgradeBillOf`). */
export function seatBillsOf(world: World, ctx: ContentContext, player: number): BillsByType {
  return nationBillsOf(world, ctx.content, playerPlacementTribes(world, player)?.[0]);
}
