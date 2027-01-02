import { Carrying, ChildOrder, ownerOf, Position, removeCurrentAtomic } from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeOfPosition } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { leavesWorkForMeal } from '../../orders/meal-break.js';
import { cookingWareOf, isFood, settlerIdentity } from '../../readviews/index.js';
import { startDrop } from '../../settlers/atomics/start.js';
import { isServedAtHome } from '../../settlers/drives/home-errands.js';
import { stepOut } from '../../settlers/indoors.js';
import { unreachableCellVeto } from '../../settlers/targets/index.js';
import { landReachAt, navigationLimitFor, rankFromSpot } from '../../signposts/index.js';
import { deliverHome, fetchFrom, HAUL_LIFT_UNITS } from '../food-haul.js';
import {
  demandedHomeQualityGoods,
  homeQualityAllowed,
  homeQualityRoom,
  homeQualityUse,
  homeQualityValue,
} from '../home-quality.js';
import { builtHomeType } from '../households.js';
import { type ChildOrderPass, claimDuty, isDrivable } from './duty.js';

/**
 * Ticks between the food searches of a wife whose last one found nothing, staggered by entity id. An
 * authored cost bound, not original behavior: her order resumes up to this long after food reaches a
 * store.
 */
export const FOOD_SEARCH_RETRY_TICKS = TICKS_PER_SECOND;

/** Larder short of the child cost: the woman hauls food home, or with none in reach the crockery that
 *  pays part of it; the husband keeps working until she waits inside. */
export function haulFood(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph | undefined,
  woman: Entity,
  home: Entity,
  missed: boolean,
  pass: ChildOrderPass,
): void {
  claimDuty(world, woman, pass);
  // Out of whatever house she waited in: the family may have moved since.
  if (!isServedAtHome(world, woman)) stepOut(world, woman);
  const load = world.tryGet(woman, Carrying);
  const loaded = load !== undefined && load.amount > 0;
  // Empty-handed between retries she has nothing to do, whether or not she is free.
  if (!loaded && missed && (ctx.tick + woman) % FOOD_SEARCH_RETRY_TICKS !== 0) return;
  if (!isDrivable(world, woman)) return;
  // The needs drive runs after this system, so a haul issued now would walk her past her meal, the food in
  // her own hands included.
  if (leavesWorkForMeal(world, ctx, woman)) return;
  const womanView = settlerIdentity(world, ctx.content, woman);
  const p = world.get(woman, Position);
  const hereNode = nodeOfPosition(p.x, p.y);
  if (loaded) {
    if (!isFood(ctx, load.goodType) && !homeTakesCrockery(world, ctx, home, load.goodType)) {
      startDrop(world, ctx, woman); // free her hands of a load that pays for no child first
      return;
    }
    removeCurrentAtomic(world, woman); // see enterHome in order.ts
    deliverHome(world, ctx, terrain, woman, womanView, home, hereNode);
    return;
  }
  // This pass runs before the planner releases her last trip's claim, which must not hide its unit from her.
  pass.supply.releasePickupClaim(woman);
  // Her signpost area, else her own land: never a source across water.
  const limit =
    terrain !== undefined
      ? (navigationLimitFor(world, ctx.content, terrain, woman) ??
        landReachAt(terrain, terrain.nodeAtClamped(hereNode.hx, hereNode.hy)))
      : null;
  const here = terrain?.nodeAtClamped(hereNode.hx, hereNode.hy);
  const owner = ownerOf(world, woman);
  const rank = here === undefined ? undefined : rankFromSpot(limit, here);
  const avoid =
    terrain === undefined || here === undefined
      ? undefined
      : unreachableCellVeto(world, ctx, terrain, woman, here);
  const crockery = cookingWareOf(ctx.content);
  const source =
    pass.externalFood.nearest(hereNode, owner, home, limit, rank, avoid) ??
    (crockery !== undefined && demandedHomeQualityGoods(world, ctx, woman, home).has(crockery)
      ? pass.externalQuality.nearest(hereNode, owner, new Set([crockery]), limit, rank, avoid)
      : null);
  if (source === null) {
    // Neither lies in reach outside homes, so she waits and the order stands.
    if (!missed) world.mut(woman, ChildOrder).foodSearchMissed = true;
    return;
  }
  if (missed) world.mut(woman, ChildOrder).foodSearchMissed = undefined;
  pass.supply.stampPickupClaim(woman, {
    source: source.store,
    goodType: source.goodType,
    amount: HAUL_LIFT_UNITS,
  });
  removeCurrentAtomic(world, woman); // see enterHome in order.ts
  fetchFrom(world, ctx, terrain, woman, womanView, source, hereNode);
}

/** Whether `good` is crockery that `home`, a finished one, may use and has room for. */
function homeTakesCrockery(world: World, ctx: SystemContext, home: Entity, good: number): boolean {
  const use = homeQualityUse(ctx, good);
  const type = builtHomeType(world, ctx, home);
  return (
    use?.effect === 'cooking' &&
    type !== undefined &&
    homeQualityAllowed(world, home, 'cooking') &&
    homeQualityRoom(use, type, homeQualityValue(world, home, 'cooking')) > 0
  );
}
