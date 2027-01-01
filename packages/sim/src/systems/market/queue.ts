import { hexDistanceBetween } from '@open-northland/data';
import {
  Building,
  Carrying,
  Chat,
  CurrentAtomic,
  chatAtomicRunning,
  isMerchantChat,
  JobAssignment,
  MarketTrade,
  MoveGoal,
  PickupClaim,
  PlayerOrder,
  Position,
  Resting,
  Settler,
  Stranded,
  SupplyRun,
  writeMarketTrade,
} from '../../components/index.js';
import { ONE } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import { nodeOfPosition } from '../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../nav/terrain/index.js';
import type { ContentContext } from '../context.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { marketOf } from '../stores/index.js';
import { nextPurchase, nextSale } from './deals.js';
import { purseRoom, tradeValueOf } from './purse.js';

/** Deals the merchants of a house agree on before one of them leaves his talks to see to them. Authored value: he
 *  goes inside for several at once, and a customer waits no longer than that takes. */
export const DEALS_A_VISIT = 3;
/** The most deals a house keeps agreed on, so talks with nothing to trade do not add up to a rush later. Authored
 *  value. */
const MOST_AGREED = 2 * DEALS_A_VISIT;

/** One more deal agreed on by a merchant of `house`. */
export function agreeOnDeal(world: World, house: Entity): void {
  const agreed = world.tryGet(house, MarketTrade)?.agreed ?? 0;
  if (agreed < MOST_AGREED) writeMarketTrade(world, house, { agreed: agreed + 1 });
}

/** `merchant`'s talk with a customer ends: it earns his house a little trade value and agrees on a deal, which a
 *  merchant sees to inside ({@link strikeMarketDeals}). */
export function agreeByTalk(world: World, ctx: ContentContext, merchant: Entity): void {
  const house = world.tryGet(merchant, JobAssignment)?.workplace;
  const market = house === undefined ? undefined : marketOf(world, ctx, house);
  if (house === undefined || market === undefined) return;
  const earned = Math.min(market.talkValue, purseRoom(world, house, market));
  if (earned > 0) writeMarketTrade(world, house, { value: tradeValueOf(world, house) + earned });
  agreeOnDeal(world, house);
}

const talksToCustomer = (world: World, merchant: Entity): boolean => {
  const chat = world.tryGet(merchant, Chat);
  return chat?.seeker === true && isMerchantChat(chat.kind);
};

/** What the merchants of a house have to do. An estimate that spares idle talk, not a reservation: each deal takes
 *  what it finds at its end. */
export interface MarketWork {
  /** Deals agreed on with a unit to sell or trade value for a purchase there: work inside. */
  readonly agreed: number;
  /** True once the house keeps as many deals agreed on as it may: whoever is free and nearest sees to them. */
  readonly overdue: boolean;
  /**
   * What one more merchant talks to people about beside his colleagues' talks: a further `deal`; else `gossip` for
   * the small earnings of a talk, which the house saves up whether or not a good is set to buy; else, with all the
   * trade value it may hold, `nothing`.
   */
  readonly talk: 'deal' | 'gossip' | 'nothing';
}

const NO_WORK: MarketWork = { agreed: 0, overdue: false, talk: 'nothing' };

export function marketWorkOf(world: World, ctx: ContentContext, house: Entity): MarketWork {
  const market = marketOf(world, ctx, house);
  if (market === undefined || world.get(house, Building).built < ONE) return NO_WORK;
  let open = 0;
  const sale = nextSale(world, house, market);
  if (sale !== null) open += sale.stocked;
  const purchase = nextPurchase(world, ctx, house, market);
  if (purchase !== null) open += Math.floor(tradeValueOf(world, house) / purchase.price);
  const kept = world.tryGet(house, MarketTrade)?.agreed ?? 0;
  const agreed = Math.min(open, kept);
  open -= agreed;
  if (open > 0)
    for (const worker of assignedWorkers(world, house)) if (talksToCustomer(world, worker)) open--;
  const gossips = market.talkValue > 0 && purseRoom(world, house, market) > 0;
  return { agreed, overdue: kept >= MOST_AGREED, talk: open > 0 ? 'deal' : gossips ? 'gossip' : 'nothing' };
}

/** Whether `merchant`, whose house has its `door` there, works over a deal or is on his way in to one. */
function seesToDeal(world: World, merchant: Entity, door: NodeId): boolean {
  if (world.tryGet(merchant, CurrentAtomic)?.effect.kind === 'marketDeal') return true;
  return world.tryGet(merchant, MoveGoal)?.cell === door && !isAway(world, merchant);
}

/** Whether `merchant` is at something else, or cut off from where he was going. */
const isAway = (world: World, merchant: Entity): boolean =>
  world.has(merchant, Carrying) ||
  world.has(merchant, PickupClaim) ||
  world.has(merchant, SupplyRun) ||
  world.has(merchant, PlayerOrder) ||
  world.has(merchant, Stranded);

/** Whether `merchant` strolls by the stalls or talks there, rather than being away or at other work. */
function isAtStalls(world: World, merchant: Entity): boolean {
  if (isAway(world, merchant) || world.has(merchant, Resting)) return false;
  return !world.has(merchant, CurrentAtomic) || chatAtomicRunning(world, merchant);
}

/**
 * Whether the deals `house` has agreed on are `merchant`'s to see to: nobody else is at them, and of the merchants
 * by the stalls he is the nearest to the `door`, so the others talk on and nobody walks far for one unit. With the
 * deals `overdue` he does not wait for a nearer one to finish his talk.
 */
export function isNextAtDeals(
  world: World,
  terrain: TerrainGraph,
  house: Entity,
  merchant: Entity,
  door: NodeId,
  overdue: boolean,
): boolean {
  const { jobType } = world.get(merchant, Settler);
  const to = terrain.coordsOf(door);
  const wayOf = (e: Entity): number => {
    const { x, y } = world.get(e, Position);
    const at = nodeOfPosition(x, y);
    return hexDistanceBetween(at.hx, at.hy, to.x, to.y);
  };
  const way = wayOf(merchant);
  return assignedWorkers(world, house).every((other) => {
    if (other === merchant || world.get(other, Settler).jobType !== jobType) return true;
    if (seesToDeal(world, other, door)) return false;
    if (!isAtStalls(world, other) || (overdue && world.has(other, Chat))) return true;
    const theirs = wayOf(other);
    return theirs > way || (theirs === way && other > merchant);
  });
}
