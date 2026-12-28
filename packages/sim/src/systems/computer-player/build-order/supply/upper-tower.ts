import type { BuildingType } from '@open-northland/data';
import { Building, type GoodsLine } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { isRangedFighter } from '../../../ai-shared/military/census.js';
import { builtTowers, garrisonSlots } from '../../../ai-shared/military/defence/posts.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../../context.js';
import { ownedFightersOf } from '../../../movement/collision/owned-fighters.js';
import { computerProfileOf } from '../../difficulty.js';
import { homeStockOf } from '../../home-stock.js';
import { seatBillsOf } from '../../seat-bills.js';
import { TOWER_CONTENT_IDS } from '../ground/front.js';
import { sitesClaims } from './upgrade-supply.js';

// When a hard seat raises its towers at the upper tier (owner ruling: the lower tower goes up where the upper
// one is out of reach, and is raised later when that pays). An upper tower takes twice the loads of a lower one
// for three archers more, and both are carried by the same few builders: opened at minute 40 with every brick
// and pillar in store, upper towers stood at minutes 57 to 82 (measured).

/** How many towers a hard seat has standing before a new one goes up at the upper tier at once (authored). */
const LOWER_TOWERS_FIRST = 2;

/** Whether a new tower of `player`'s goes up at the tier above `lower` at once: always below hard; a hard seat's
 *  once {@link LOWER_TOWERS_FIRST} of its towers stand and its store holds the whole bill. */
export function upperTowerPays(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  lower: BuildingType,
): boolean {
  if (!computerProfileOf(world, player).guardsRoads || lower.upgradeTarget === undefined) return true;
  if (standingTowers(world, ctx, owned) < LOWER_TOWERS_FIRST) return false;
  return storeHolds(
    world,
    ctx,
    player,
    owned,
    seatBillsOf(world, ctx, player).get(lower.upgradeTarget) ?? [],
  );
}

/**
 * Whether a standing tower of `player`'s may rise from `lower` to the tier above it: always below hard. A rising
 * tower shoots no one, so a hard seat's does once as many towers stand as it wants (`wish`), its archers are more
 * than their posts, and its store holds what the upper tier adds to the bill.
 */
export function towerUpgradePays(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  lower: BuildingType,
  wish: number | null,
): boolean {
  if (!computerProfileOf(world, player).guardsRoads || lower.upgradeTarget === undefined) return true;
  if (wish !== null && standingTowers(world, ctx, owned) < wish) return false;
  if (archersOf(world, ctx, player) <= postsOf(world, ctx, owned)) return false;
  const bills = seatBillsOf(world, ctx, player);
  const paid = new Map(bills.get(lower.typeId)?.map(({ goodType, amount }) => [goodType, amount]));
  const added = (bills.get(lower.upgradeTarget) ?? []).map(({ goodType, amount }) => ({
    goodType,
    amount: amount - (paid.get(goodType) ?? 0),
  }));
  return storeHolds(
    world,
    ctx,
    player,
    owned,
    added.filter(({ amount }) => amount > 0),
  );
}

/** Whether the store holds every line of `bill` beyond what the seat's sites hold or still lack. */
function storeHolds(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  bill: readonly GoodsLine[],
): boolean {
  const claimed = sitesClaims(world, ctx, owned);
  const stock = homeStockOf(world, ctx, player);
  return bill.every(({ goodType, amount }) =>
    stock.exceeds(goodType, (claimed.get(goodType) ?? 0) + amount - 1),
  );
}

function archersOf(world: World, ctx: SystemContext, player: number): number {
  return ownedFightersOf(world, ctx.content, player).filter((e) => isRangedFighter(world, ctx, e)).length;
}

/** How many archers the finished towers of `owned` hold. */
function postsOf(world: World, ctx: SystemContext, owned: readonly Entity[]): number {
  let posts = 0;
  for (const tower of builtTowers(world, ctx, owned))
    for (const count of garrisonSlots(world, ctx, tower).values()) posts += count;
  return posts;
}

/** How many of `owned` are finished towers. */
export function standingTowers(world: World, ctx: SystemContext, owned: readonly Entity[]): number {
  const index = contentIndex(ctx.content);
  let standing = 0;
  for (const e of owned) {
    const id = index.buildings.get(world.get(e, Building).buildingType)?.id;
    if (id !== undefined && TOWER_CONTENT_IDS.includes(id) && isBuilt(world, e)) standing++;
  }
  return standing;
}
