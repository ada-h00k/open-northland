import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from '../../core/loop.js';
import { defineComponent, type Entity, type World } from '../../ecs/world.js';

/** What a market's merchants do with a good they trade: sell the owner's units or buy new ones. */
export type MarketDeal = 'sell' | 'buy';

export interface MarketDealEntry {
  readonly goodType: number;
  readonly deal: MarketDeal;
}

/**
 * The orders and the trade value of one market house. Our own mechanic, not the original's. Added with the
 * first good the player sets, the first talk that earns or the first spoils; the trade value stays with the
 * house when every good is taken off.
 */
export const MarketTrade = defineComponent<{
  /** The goods set to sell or buy, ascending by good; replaced as a whole, never edited in place. */
  deals: readonly MarketDealEntry[];
  /** Points earned by sales, talks and spoils and not yet spent on purchases. */
  value: number;
  /** Deals its merchants agreed on and none has seen to inside yet. */
  agreed: number;
}>('MarketTrade', 'economy');

const NO_DEALS: readonly MarketDealEntry[] = [];

/** Change the trade of a market `house`, which begins with nothing ordered and nothing earned. */
export function writeMarketTrade(
  world: World,
  house: Entity,
  change: Partial<{ deals: readonly MarketDealEntry[]; value: number; agreed: number }>,
): void {
  if (world.has(house, MarketTrade)) Object.assign(world.mut(house, MarketTrade), change);
  else world.add(house, MarketTrade, { deals: [], value: 0, agreed: 0, ...change });
}

/** The goods `house` is set to trade, ascending; none for a house without orders. */
export function marketDealsOf(world: World, house: Entity): readonly MarketDealEntry[] {
  return world.tryGet(house, MarketTrade)?.deals ?? NO_DEALS;
}

export function marketDealOf(world: World, house: Entity, goodType: number): MarketDeal | undefined {
  return marketDealsOf(world, house).find((entry) => entry.goodType === goodType)?.deal;
}

/** Glut counted for one unit traded, and for one point of spoils. Fine enough that the slow return to the
 *  balance moves it each step. */
export const GLUT_PER_UNIT = 1000;

/**
 * How far one player's trade has moved the market of each good, over all its market houses: above zero
 * after sales, which lowers the price, below zero after purchases, which raises it. Beside them the glut of
 * his spoils of war, which lowers what the next ones bring. One carrier entity per player, created with its
 * first deal or spoils and destroyed once everything is back at rest.
 */
export const MarketGluts = defineComponent<{
  /** The player slot the gluts belong to (`[0, MAX_PLAYERS)`). */
  player: number;
  /** Good type -> glut in {@link GLUT_PER_UNIT} parts, never zero. */
  gluts: Map<number, number>;
  /** Points of spoils at their full rate not forgotten yet, in {@link GLUT_PER_UNIT} parts. */
  spoils: number;
}>('MarketGluts', 'players');

/** `player`'s glut carrier, the lowest id should more than one ever exist, or null while its prices rest. */
export function marketGlutsEntity(world: World, player: number): Entity | null {
  let best: Entity | null = null;
  for (const e of world.query(MarketGluts)) {
    if (world.get(e, MarketGluts).player !== player) continue;
    if (best === null || e < best) best = e;
  }
  return best;
}

export function marketGlutOf(world: World, player: number | undefined, goodType: number): number {
  if (player === undefined) return 0;
  const carrier = marketGlutsEntity(world, player);
  return carrier === null ? 0 : (world.get(carrier, MarketGluts).gluts.get(goodType) ?? 0);
}

/** Set `player`'s glut of one good, keeping the carrier to the players whose market is off its balance. */
export function writeMarketGlut(world: World, player: number, goodType: number, glut: number): void {
  const carrier = marketGlutsEntity(world, player);
  if (carrier === null) {
    if (glut !== 0)
      world.add(world.create(), MarketGluts, { player, gluts: new Map([[goodType, glut]]), spoils: 0 });
    return;
  }
  const { gluts } = world.mut(carrier, MarketGluts);
  if (glut === 0) gluts.delete(goodType);
  else gluts.set(goodType, glut);
  dropRestedGluts(world, carrier);
}

export function spoilsGlutOf(world: World, player: number): number {
  const carrier = marketGlutsEntity(world, player);
  return carrier === null ? 0 : world.get(carrier, MarketGluts).spoils;
}

export function addSpoilsGlut(world: World, player: number, glut: number): void {
  const carrier = marketGlutsEntity(world, player);
  if (carrier === null) world.add(world.create(), MarketGluts, { player, gluts: new Map(), spoils: glut });
  else world.mut(carrier, MarketGluts).spoils += glut;
}

/** Destroy a glut carrier once all it counts is back at rest. */
export function dropRestedGluts(world: World, carrier: Entity): void {
  const { gluts, spoils } = world.get(carrier, MarketGluts);
  if (gluts.size === 0 && spoils === 0) world.destroy(carrier);
}

/** The spoils taken in within one slot of time that began at tick `from`. */
export interface SpoilsSlot {
  readonly from: number;
  readonly value: number;
}

/** The time the last minute's spoils are told by, five seconds, so a battle keeps a dozen figures. */
const SPOILS_SLOT_TICKS = 5 * TICKS_PER_SECOND;

/**
 * What one player's markets took in by war, for the player to read: no rule reads it. One carrier entity per
 * player, created with the first spoils and kept for the whole game, whatever becomes of the market.
 */
export const WarSpoils = defineComponent<{
  /** The player slot that earned them (`[0, MAX_PLAYERS)`). */
  player: number;
  /** Trade value of the whole game, spent or not. */
  total: number;
  /** That of the minute before the last spoils, oldest first; replaced as a whole. */
  recent: readonly SpoilsSlot[];
}>('WarSpoils', 'players');

const withinMinute = (slot: SpoilsSlot, tick: number): boolean => tick - slot.from < TICKS_PER_MINUTE;

export function recordSpoils(world: World, player: number, tick: number, value: number): void {
  let carrier: Entity | undefined;
  for (const e of world.query(WarSpoils)) if (world.get(e, WarSpoils).player === player) carrier = e;
  if (carrier === undefined) {
    carrier = world.create();
    world.add(carrier, WarSpoils, { player, total: 0, recent: [] });
  }
  const spoils = world.mut(carrier, WarSpoils);
  spoils.total += value;
  const from = tick - (tick % SPOILS_SLOT_TICKS);
  const slots = spoils.recent.filter((slot) => withinMinute(slot, tick));
  const last = slots.at(-1);
  spoils.recent =
    last?.from === from
      ? [...slots.slice(0, -1), { from, value: last.value + value }]
      : [...slots, { from, value }];
}

/** The trade value in `slots` taken in the minute before `tick`. */
export function spoilsOfLastMinute(slots: readonly SpoilsSlot[], tick: number): number {
  return slots.reduce((sum, slot) => (withinMinute(slot, tick) ? sum + slot.value : sum), 0);
}

/** Units of one good traded and the trade value they changed hands for. */
export interface TradeSum {
  readonly units: number;
  readonly value: number;
}

/**
 * What one player's markets sold and bought, for the player to read: no rule reads it. One carrier entity per
 * player, created with the first deal and kept for the whole game, whatever becomes of the market.
 */
export const MarketTurnover = defineComponent<{
  /** The player slot whose markets traded (`[0, MAX_PLAYERS)`). */
  player: number;
  /** Good type -> what its sales came to. */
  sell: Map<number, TradeSum>;
  /** Good type -> what its purchases came to. */
  buy: Map<number, TradeSum>;
}>('MarketTurnover', 'players');

export function recordMarketDeal(
  world: World,
  player: number,
  deal: MarketDeal,
  goodType: number,
  { units, value }: TradeSum,
): void {
  let carrier: Entity | undefined;
  for (const e of world.query(MarketTurnover))
    if (world.get(e, MarketTurnover).player === player) carrier = e;
  if (carrier === undefined) {
    carrier = world.create();
    world.add(carrier, MarketTurnover, { player, sell: new Map(), buy: new Map() });
  }
  const sums = world.mut(carrier, MarketTurnover)[deal];
  const before = sums.get(goodType);
  sums.set(goodType, { units: (before?.units ?? 0) + units, value: (before?.value ?? 0) + value });
}
