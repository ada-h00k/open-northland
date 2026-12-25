import { MarketTrade, marketDealOf, marketDealsOf } from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { marketOf } from '../stores/index.js';

/** Set what a market's merchants do with one good - see the command doc. */
export function setMarketDeal(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'setMarketDeal' }>,
): void {
  const { building: house, goodType, deal } = command;
  if (!world.isAlive(house)) return;
  const good = marketOf(world, ctx, house)?.goods.find((traded) => traded.goodType === goodType);
  if (good === undefined || (deal === 'sell' && !good.sellable)) return;
  if ((marketDealOf(world, house, goodType) ?? 'none') === deal) return;
  const deals = marketDealsOf(world, house).filter((entry) => entry.goodType !== goodType);
  if (deal !== 'none') deals.push({ goodType, deal });
  deals.sort((a, b) => a.goodType - b.goodType);
  if (world.has(house, MarketTrade)) world.mut(house, MarketTrade).deals = deals;
  else world.add(house, MarketTrade, { deals, value: 0 });
}
