import {
  addSpoilsGlut,
  GLUT_PER_UNIT,
  recordSpoils,
  spoilsGlutOf,
  writeMarketTrade,
} from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import { ownedBuildings } from '../ai-shared/seat-roster.js';
import type { SystemContext } from '../context.js';
import { isFinishedHouse } from '../readviews/index.js';
import { marketOf } from '../stores/index.js';
import { type Fallen, spoilsValue, spoilsWorth } from './prices.js';
import { purseRoom, tradeValueOf } from './purse.js';

/**
 * Pay `player`'s market for a `fallen` enemy his side brought down, whatever brought it down and wherever.
 * Our own rule: it pays at the rate his spoils of the last minutes leave, and what the house has no room for is
 * lost. A player with no finished market that takes spoils earns none, and his rate does not fall.
 */
export function takeSpoils(world: World, ctx: SystemContext, player: number, fallen: Fallen): void {
  for (const house of ownedBuildings(world, player)) {
    const market = marketOf(world, ctx, house);
    if (market?.spoils === undefined || !isFinishedHouse(world, house)) continue;
    const paid = spoilsValue(market.spoils, fallen, spoilsGlutOf(world, player));
    addSpoilsGlut(world, player, spoilsWorth(market.spoils, fallen) * GLUT_PER_UNIT);
    const taken = Math.min(paid, purseRoom(world, house, market));
    if (taken > 0) {
      writeMarketTrade(world, house, { value: tradeValueOf(world, house) + taken });
      recordSpoils(world, player, ctx.tick, taken);
    }
    return;
  }
}
