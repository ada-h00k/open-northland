import {
  addSpoilsGlut,
  GLUT_PER_UNIT,
  MarketTrade,
  spoilsGlutOf,
  writeMarketTrade,
} from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import { isBuilt, ownedBuildings } from '../ai-shared/seat-roster.js';
import type { ContentContext } from '../context.js';
import { marketOf } from '../stores/index.js';
import { type SpoilsKind, spoilsValue } from './prices.js';
import { purseRoom, tradeValueOf } from './purse.js';

/**
 * Pay `player`'s market for an enemy of `kind` his side brought down, whatever brought it down and wherever.
 * Our own rule: it pays at the rate his spoils of the last minutes leave, and what the house has no room for is
 * lost. A player with no finished market that takes spoils earns none, and his rate does not fall.
 */
export function takeSpoils(world: World, ctx: ContentContext, player: number, kind: SpoilsKind): void {
  for (const house of ownedBuildings(world, player)) {
    const market = marketOf(world, ctx, house);
    if (market?.spoils === undefined || !isBuilt(world, house)) continue;
    const paid = spoilsValue(market.spoils, kind, spoilsGlutOf(world, player));
    addSpoilsGlut(world, player, market.spoils[kind] * GLUT_PER_UNIT);
    const taken = Math.min(paid, purseRoom(world, house, market));
    if (taken > 0) {
      writeMarketTrade(world, house, {
        value: tradeValueOf(world, house) + taken,
        spoils: (world.tryGet(house, MarketTrade)?.spoils ?? 0) + taken,
      });
    }
    return;
  }
}
