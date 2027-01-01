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
  /** Points of the owner's spoils of war the house ever took in, spent or not. */
  spoils: number;
}>('MarketTrade', 'economy');

const NO_DEALS: readonly MarketDealEntry[] = [];

/** Change the trade of a market `house`, which begins with nothing ordered and nothing earned. */
export function writeMarketTrade(
  world: World,
  house: Entity,
  change: Partial<{ deals: readonly MarketDealEntry[]; value: number; spoils: number }>,
): void {
  if (world.has(house, MarketTrade)) Object.assign(world.mut(house, MarketTrade), change);
  else world.add(house, MarketTrade, { deals: NO_DEALS, value: 0, spoils: 0, ...change });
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
