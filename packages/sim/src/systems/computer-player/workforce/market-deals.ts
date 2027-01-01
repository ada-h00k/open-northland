import type { Market, MarketGood } from '@open-northland/data';
import {
  JobAssignment,
  type MarketDeal,
  MarketTrade,
  marketDealOf,
  marketDealsOf,
  marketGlutOf,
  Settler,
  TradeRoute,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeSettlers, seatColonies } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { marketBuyPrice, marketSellPrice, purseRoom } from '../../market/index.js';
import { mayChangeTrade } from '../../orders/guards.js';
import { jobEnabled, typeAllowed } from '../../progression/index.js';
import { isEdibleFoodIn, isTraderJob } from '../../readviews/index.js';
import { dealtGoods, marketOf } from '../../stores/index.js';
import type { ComputerProfile } from '../difficulty.js';
import { seatNation } from '../herd.js';
import { COLLECTED_GOOD_IDS } from './collectors/index.js';
import { seatFleetReserve } from './craft.js';
import { SHOES_STOCK_UNITS } from './craft-plans.js';
import { FOOD_COMFORT_UNITS_PER_SETTLER, FOOD_SHORT_UNITS_PER_SETTLER, storedFoodUnits } from './food.js';
import type { SeatSupply } from './supply.js';

// Owner ruling: a computer seat sells what it has too much of at its market, the leather and wool of its herds
// above all, and buys the goods it needs most. The lines are authored.

/** The units a seat keeps of a good no supply line sizes before it sells the rest, by stable content id: a shelf
 *  for each of its tailors, spice for its men's drinks, the shoes its tailors hold their stock to. A good missing
 *  here and without supply lines is never sold: crockery and furniture are made of clay and wood it buys dear,
 *  and coins are struck from gold. */
const KEPT_UNITS_BY_GOOD_ID: Readonly<Record<string, number>> = {
  leather: 20,
  wool: 20,
  spice: 20,
  shoes: SHOES_STOCK_UNITS,
  parchment: 20,
};

/** The units past its line that put a good on sale: a shelf of the market, so its carrier brings a load worth
 *  the walk. The sale runs until the stock is back at the line. */
const SALE_FROM_UNITS = 10;

/** The goods a seat's herds bring in with the meat, and what its tailors make of the leather, by stable content
 *  id: while it has too much of one it sells nothing else, since they never run out and wood, clay and stone do. */
const HERD_GOOD_IDS: readonly string[] = ['leather', 'wool', 'shoes', 'parchment'];

/** The ore nothing but a deposit yields that a seat out of it can arm nobody without, by stable content id. Gold
 *  is no such need: a mint strikes each unit at once and would keep the seat buying it for good. */
const ARMS_ORE_GOOD_ID = 'iron';

/** What the seat's markets buy, the first need it has alone: a dear good never comes while the trade value goes
 *  into others. `missing` is a material its sites or the ore its smiths are all but out of, `hungry` food for
 *  its mouths, `useful` the rest: more of these up to comfort, and any other good its workshops run short of. */
const NEEDS = ['missing', 'hungry', 'useful'] as const;
type Need = (typeof NEEDS)[number];

/** The open deals a merchant, and the units on sale a carrier, of a market is posted for (authored): a shelf. */
const DEALS_PER_POST = 10;

/** The merchants a market that can strike no deal keeps (authored): one, who keeps the neighbours company and is
 *  at his stall when a good comes to spare. */
const RESTING_MERCHANTS = 1;

/** The merchants who gossip up the trade value of a purchase the market cannot pay for yet: two, and in a large
 *  town one for each so many of its settlers, who find that many visitors with nothing else to do (authored). */
const GOSSIPING_MERCHANTS = 2;
const SETTLERS_PER_GOSSIPING_MERCHANT = 50;

/** The seat a market's trade and crew are decided for. */
export interface TradingSeat {
  readonly player: number;
  readonly owned: readonly Entity[];
  readonly supply: SeatSupply;
  readonly profile: ComputerProfile;
}

/** The seat's reads its trade is decided by, taken once per {@link SeatSupply}, so once a decision. */
interface TradeReads {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly player: number;
  readonly supply: SeatSupply;
  /** The units of each good it leaves in stock for the ships it lacks. */
  readonly fleet: ReadonlyMap<number, number>;
}

const readsBySupply = new WeakMap<SeatSupply, TradeReads>();

function tradeReads(world: World, ctx: SystemContext, seat: TradingSeat): TradeReads {
  const { player, supply, profile } = seat;
  let reads = readsBySupply.get(supply);
  if (reads === undefined) {
    reads = { world, ctx, player, supply, fleet: seatFleetReserve(world, ctx, player, profile) };
    readsBySupply.set(supply, reads);
  }
  return reads;
}

const idOf = (ctx: SystemContext, good: number): string =>
  contentIndex(ctx.content).goods.get(good)?.id ?? '';

/** The units of `good` the seat may sell now, negative while it holds less than it keeps; null for a good it
 *  never sells. A good with supply lines is spare past its glut line, once its sites have theirs. What lies on
 *  its workshops' input shelves is none to sell: the market could only draw on the stores of what is left. */
function spareUnits({ ctx, supply, fleet }: TradeReads, good: number): number | null {
  if (isEdibleFoodIn(ctx.content, good)) return null;
  const held = supply.units(good) - supply.freeUnits(good) + (fleet.get(good) ?? 0);
  const lines = supply.lines(good);
  const surplus = supply.surplus(good);
  if (lines !== undefined && surplus !== undefined) return surplus - held - lines.glut;
  const kept = KEPT_UNITS_BY_GOOD_ID[idOf(ctx, good)];
  return kept === undefined ? null : supply.units(good) - held - kept;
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
  if ((material || id === ARMS_ORE_GOOD_ID) && supply.isUnder(good, 'short')) return 'missing';
  if (material) return held && supply.isUnder(good, 'comfort') ? 'useful' : null;
  return supply.isUnder(good, held ? 'glut' : 'comfort') ? 'useful' : null;
}

/**
 * The orders that set each of the seat's finished markets among `owned` to sell the seat's spare goods, its
 * herds' ({@link HERD_GOOD_IDS}) before any other, and to buy the goods of the first of its {@link NEEDS}. A
 * deal already set is never sent again. The merchants themselves weigh the prices.
 */
export function marketDealOrders(world: World, ctx: SystemContext, seat: TradingSeat): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const { owned } = seat;
  for (let i = 0; i < owned.length; i++) {
    const building = owned[i] as Entity;
    const market = marketOf(world, ctx, building);
    if (market === undefined || !isBuilt(world, building)) continue;
    const reads = tradeReads(world, ctx, seat);
    const dealOf = (good: MarketGood): MarketDeal | undefined => marketDealOf(world, building, good.goodType);
    const needs = new Map(
      market.goods.map((good) => [good, needOf(reads, good.goodType, dealOf(good) === 'buy')]),
    );
    const first = NEEDS.find((need) => [...needs.values()].includes(need));
    const spare = market.goods.filter((good) => {
      const units = good.sellable && needs.get(good) === null ? spareUnits(reads, good.goodType) : null;
      return units !== null && units > (dealOf(good) === 'sell' ? 0 : SALE_FROM_UNITS);
    });
    const herdGoods = spare.filter((good) => HERD_GOOD_IDS.includes(idOf(ctx, good.goodType)));
    const sold = herdGoods.length > 0 ? herdGoods : spare;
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

/** The people a market employs this decision, or has now. */
export interface MarketCrew {
  readonly merchants: number;
  readonly carriers: number;
}

/**
 * The crew `house`, a market of `seat`'s, has work for as its orders stand: a merchant for each
 * {@link DEALS_PER_POST} deals open to it, units the seat has to spare of the goods on sale or units its trade
 * value pays for, and a carrier for each as many on sale. A crew `held` beyond that keeps one man over it, so a
 * unit more or less neither hires nor releases. While it has a purchase to make it keeps at least the merchants
 * the town has gossip for, and with no order to buy {@link RESTING_MERCHANTS} alone.
 */
export function marketCrew(
  world: World,
  ctx: SystemContext,
  seat: TradingSeat,
  house: Entity,
  market: Market,
  held: MarketCrew,
): MarketCrew {
  const reads = tradeReads(world, ctx, seat);
  const deals = marketDealsOf(world, house);
  const value = world.tryGet(house, MarketTrade)?.value ?? 0;
  const glut = (good: MarketGood): number => marketGlutOf(world, seat.player, good.goodType);
  const room = purseRoom(world, house, market);
  let onSale = 0;
  for (const good of dealtGoods(market, deals, 'sell'))
    if (marketSellPrice(good, glut(good)) <= room)
      onSale += Math.max(0, spareUnits(reads, good.goodType) ?? 0);
  let payable = 0;
  const bought = dealtGoods(market, deals, 'buy');
  for (const good of bought)
    payable = Math.max(payable, Math.floor(value / marketBuyPrice(market, good, glut(good))));
  const open = Math.max(onSale, payable);
  const settlers = homeSettlers(world, ctx, seat.player).length;
  const gossiping = Math.max(GOSSIPING_MERCHANTS, Math.floor(settlers / SETTLERS_PER_GOSSIPING_MERCHANT));
  const least = bought.length > 0 ? gossiping : RESTING_MERCHANTS;
  if (open === 0) return { merchants: least, carriers: 0 };
  const posts = (units: number, now: number): number => {
    const called = Math.ceil(units / DEALS_PER_POST);
    return Math.max(called, Math.min(now, called + 1));
  };
  return {
    merchants: Math.max(least, posts(open, held.merchants)),
    carriers: onSale === 0 ? 0 : posts(onSale, held.carriers),
  };
}

/** Whether `player`'s nation may raise a house that runs a market. */
function mayRaiseMarket(world: World, ctx: SystemContext, player: number): boolean {
  const nation = seatNation(world, player);
  return (
    nation !== undefined &&
    ctx.content.buildings.some(
      (type) => type.market !== undefined && typeAllowed(world, ctx, player, nation, 'house', type.typeId),
    )
  );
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
 * workplace. A man whose trade a script fixes, one of a seat that could make no other merchant, or of a nation
 * without markets, whom his map gave the trade, keeps it.
 */
export function releasedMerchants(
  world: World,
  ctx: SystemContext,
  player: number,
  builderJob: number | null,
): PlayerCommand[] {
  if (builderJob === null || !mayRaiseMarket(world, ctx, player)) return [];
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
