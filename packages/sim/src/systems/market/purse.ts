import type { Market } from '@open-northland/data';
import { MarketTrade, ownerOf } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { ownedSettlers } from '../ai-shared/seat-roster.js';
import { marketPurse } from './prices.js';

export const tradeValueOf = (world: World, house: Entity): number =>
  world.tryGet(house, MarketTrade)?.value ?? 0;

/** The trade value `house` may hold now ({@link marketPurse}). Losing people takes none it already holds. */
export function purseOf(world: World, house: Entity, market: Market): number {
  const player = ownerOf(world, house);
  return marketPurse(market, player === undefined ? 0 : ownedSettlers(world, player).length);
}

/** The trade value `house` may still take in. */
export function purseRoom(world: World, house: Entity, market: Market): number {
  return Math.max(0, purseOf(world, house, market) - tradeValueOf(world, house));
}
