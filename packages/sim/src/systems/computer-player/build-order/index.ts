import { playerPlacementTribes } from '../../../components/index.js';
import type { World } from '../../../ecs/world.js';
import { BUILD_ORDER_BEAT, BUILD_ORDER_EVERY_DECISIONS, ROOM_REVIEW_PHASE } from '../../ai-shared/cadence.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { seatBaseOf } from '../base.js';
import { computerProfileOf } from '../difficulty.js';
import type { ComputerModule } from '../index.js';
import type { SeatGround } from './decision.js';
import { keepSeatRoom, roomReviewDue } from './ground/room.js';
import type { BuildOrder } from './order/entries.js';
import { seatBuildOrder } from './order/seat-order.js';
import { runBuildOrder } from './run.js';
import { housingCap } from './site-budget.js';
import { seatSiege } from './towers/siege.js';

export { TOWER_CONTENT_IDS } from './ground/front.js';
export * from './order/default-order.js';
export type { EntryStatus, LineStatuses } from './order/entries.js';
export * from './order/entries.js';
export * from './order/limits.js';
export {
  ARCHETYPE_TUNING,
  defenceFirst,
  seatBuildOrder,
  seatSitePace,
  seatTuning,
  shapeBuildOrder,
} from './order/seat-order.js';
export { crewSiteCap, EARNED_WORKSHOP_EXTRA_SITES, MEN_PER_OPEN_SITE } from './site-budget.js';
export { collectorGoodStocked, collectorGoodsWanted, entryStatuses, lineStatuses } from './steps/status.js';
export { type Siege, seatSiege } from './towers/siege.js';
export { DEFENCE_FIRST_WANT_PCT, OPENING_DEFENCE } from './towers/tower-defence.js';

/** The seat's build order ({@link runBuildOrder}) as a decision module. */
export function buildOrderModule(order: BuildOrder): ComputerModule {
  return {
    id: 'houseBuild',
    run: (world, ctx, player) => runBuildOrder(world, ctx, player, order),
    everyDecisions: BUILD_ORDER_EVERY_DECISIONS,
    beat: BUILD_ORDER_BEAT,
  };
}

/**
 * The seat's room review ({@link keepSeatRoom}) as a module of its own, on the road module's tick: a review
 * walks the whole placement area, a few milliseconds, which the build order's own tick has no room for.
 * The build order reads the room the last review left, so every step of a decision reads the same room.
 */
export function roomReviewModule(order: BuildOrder): ComputerModule {
  return {
    id: 'houseBuild',
    phase: ROOM_REVIEW_PHASE,
    run: (world, ctx, player) => {
      reviewSeatRoom(world, ctx, player, order);
      return [];
    },
  };
}

function reviewSeatRoom(world: World, ctx: SystemContext, player: number, fullOrder: BuildOrder): void {
  const terrain = ctx.terrain;
  if (terrain === undefined || !roomReviewDue(world, ctx, player)) return;
  const base = seatBaseOf(world, ctx, player);
  const anchor = base === null ? null : anchorNodeOf(world, base);
  const tribe = playerPlacementTribes(world, player)?.[0];
  if (anchor === null || tribe === undefined) return;
  const order = seatBuildOrder(world, ctx, player, fullOrder, computerProfileOf(world, player));
  const owned = homeBuildings(world, ctx, player);
  const underFire = () => seatSiege(world, ctx, terrain, player, owned).underFire;
  const ground: SeatGround = { world, ctx, terrain, player, owned, anchor, tribe, underFire };
  keepSeatRoom(ground, housingCap(world, player, order));
}
