import type { MarketGood } from '@open-northland/data';
import {
  JobAssignment,
  type MarketDeal,
  marketDealOf,
  Settler,
  TradeRoute,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeSettlers, seatColonies } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { mayChangeTrade } from '../../orders/guards.js';
import { jobEnabled } from '../../progression/index.js';
import { isEdibleFoodIn, isTraderJob } from '../../readviews/index.js';
import { marketOf } from '../../stores/index.js';
import { COLLECTED_GOOD_IDS } from './collectors/index.js';
import { FOOD_COMFORT_UNITS_PER_SETTLER, FOOD_SHORT_UNITS_PER_SETTLER, storedFoodUnits } from './food.js';
import type { SeatSupply } from './supply.js';

// Owner ruling: a computer seat sells what it has too much of at its market, the leather and wool of its herds
// above all, and buys the goods it needs most. The lines are authored.

/** The units a seat keeps of a good no supply line sizes before it sells the rest, by stable content id: a shelf
 *  for each of its tailors and one more, spice for its men's drinks, the wares its homes and people wear out. A
 *  good missing here and without supply lines is never sold, coins among them: they are struck from the gold it
 *  buys dear. */
const KEPT_UNITS_BY_GOOD_ID: Readonly<Record<string, number>> = {
  leather: 20,
  wool: 20,
  spice: 20,
  crockery: 20,
  furniture: 20,
  shoes: 20,
  parchment: 20,
};

/** The units past its line that put a good on sale: a shelf of the market, so its carrier brings a load worth
 *  the walk. The sale runs until the stock is back at the line. */
const SALE_FROM_UNITS = 10;

/** What a seat's herds bring in with the meat and the wares its workshops made too many of, by stable content id:
 *  while it has too much of one it sells nothing else, since its wood, clay and stone run out. */
const FIRST_SOLD_GOOD_IDS: readonly string[] = [
  'leather',
  'wool',
  'crockery',
  'furniture',
  'shoes',
  'parchment',
];

/** The raw goods nothing but a deposit yields, by stable content id: a seat out of them leaves its smiths and
 *  coiners idle. */
const ORE_GOOD_IDS: readonly string[] = ['iron', 'gold'];

/** What the seat's markets buy, the first need it has alone: a dear good never comes while the trade value goes
 *  into others. `missing` is a material its sites or an ore its workshops are all but out of, `hungry` food for
 *  its mouths, `useful` the rest: more of these up to comfort, and any other good its workshops run short of. */
const NEEDS = ['missing', 'hungry', 'useful'] as const;
type Need = (typeof NEEDS)[number];

/** The seat's reads one pass over its markets takes. */
interface TradeReads {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly player: number;
  readonly supply: SeatSupply;
}

const idOf = (ctx: SystemContext, good: number): string =>
  contentIndex(ctx.content).goods.get(good)?.id ?? '';

/** The units of `good` the seat may sell now, negative while it holds less than it keeps; null for a good it
 *  never sells. A good with supply lines is spare past its glut line, once its sites have theirs. */
function spareUnits({ ctx, supply }: TradeReads, good: number): number | null {
  if (isEdibleFoodIn(ctx.content, good)) return null;
  const lines = supply.lines(good);
  const surplus = supply.surplus(good);
  if (lines !== undefined && surplus !== undefined) return surplus - lines.glut;
  const kept = KEPT_UNITS_BY_GOOD_ID[idOf(ctx, good)];
  return kept === undefined ? null : supply.units(good) - kept;
}

/** The seat's {@link Need} of `good`, or null while it has enough. `held` is whether its market buys it already:
 *  the purchase then goes on past the short line, as a `useful` one. */
function needOf(reads: TradeReads, good: number, held: boolean): Need | null {
  const { world, ctx, player, supply } = reads;
  if (isEdibleFoodIn(ctx.content, good)) {
    const settlers = homeSettlers(world, ctx, player).length;
    const food = storedFoodUnits(ctx.content, supply);
    if (food < settlers * FOOD_SHORT_UNITS_PER_SETTLER) return 'hungry';
    return held && food < settlers * FOOD_COMFORT_UNITS_PER_SETTLER ? 'useful' : null;
  }
  const id = idOf(ctx, good);
  const material = COLLECTED_GOOD_IDS.includes(id);
  if (!material && supply.plannedConsumers(good) === 0) return null;
  if ((material || ORE_GOOD_IDS.includes(id)) && supply.isUnder(good, 'short')) return 'missing';
  if (material) return held && supply.isUnder(good, 'comfort') ? 'useful' : null;
  return supply.isUnder(good, held ? 'glut' : 'comfort') ? 'useful' : null;
}

/**
 * The orders that set each of the seat's finished markets among `owned` to sell the seat's spare goods, those of
 * its herds and workshops ({@link FIRST_SOLD_GOOD_IDS}) before any other, and to buy the goods of the first of its
 * {@link NEEDS}. A deal already set is never sent again. The merchants themselves weigh the prices.
 */
export function marketDealOrders(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  supply: SeatSupply,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const reads: TradeReads = { world, ctx, player, supply };
  for (let i = 0; i < owned.length; i++) {
    const building = owned[i] as Entity;
    const market = marketOf(world, ctx, building);
    if (market === undefined || !isBuilt(world, building)) continue;
    const dealOf = (good: MarketGood): MarketDeal | undefined => marketDealOf(world, building, good.goodType);
    const needs = new Map(
      market.goods.map((good) => [good, needOf(reads, good.goodType, dealOf(good) === 'buy')]),
    );
    const first = NEEDS.find((need) => [...needs.values()].includes(need));
    const spare = market.goods.filter((good) => {
      const units = good.sellable && needs.get(good) === null ? spareUnits(reads, good.goodType) : null;
      return units !== null && units > (dealOf(good) === 'sell' ? 0 : SALE_FROM_UNITS);
    });
    const ahead = spare.filter((good) => FIRST_SOLD_GOOD_IDS.includes(idOf(ctx, good.goodType)));
    const sold = ahead.length > 0 ? ahead : spare;
    for (const good of market.goods) {
      const { goodType } = good;
      const need = needs.get(good) ?? null;
      let deal: MarketDeal | 'none' = 'none';
      if (need !== null && need === first) deal = 'buy';
      else if (sold.includes(good)) deal = 'sell';
      if (deal !== (dealOf(good) ?? 'none'))
        commands.push({ kind: 'setMarketDeal', building, goodType, deal });
    }
  }
  return commands;
}

function mayLeaveTrading(world: World, ctx: SystemContext, player: number, e: Entity): boolean {
  const { jobType, tribe } = world.get(e, Settler);
  return (
    jobType !== null &&
    isTraderJob(ctx.content, jobType) &&
    mayChangeTrade(world, e) &&
    jobEnabled(world, ctx, player, tribe, jobType)
  );
}

/**
 * The seat's men of the merchant's trade with no stall and no route, as a razed market leaves them, sent back to
 * the builders: the allocator counts every trader as spoken for, since a colony's plies its route without a
 * workplace. A man whose trade a script fixes, or one of a seat that could make no other merchant, keeps it.
 */
export function releasedMerchants(
  world: World,
  ctx: SystemContext,
  player: number,
  builderJob: number | null,
): PlayerCommand[] {
  if (builderJob === null) return [];
  const colonyTraders = new Set(
    seatColonies(world, player).flatMap(({ route, relief }) => [route?.trader, relief?.trader]),
  );
  return homeSettlers(world, ctx, player)
    .filter(
      (e) =>
        mayLeaveTrading(world, ctx, player, e) &&
        !world.has(e, JobAssignment) &&
        !world.has(e, TradeRoute) &&
        !colonyTraders.has(e),
    )
    .map((entity) => ({ kind: 'setJob', entity, jobType: builderJob }));
}
