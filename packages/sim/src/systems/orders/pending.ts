import type { AiOrderOrigin } from '../../components/ai/order.js';
import {
  AiOrder,
  type DeferrableOrderCommand,
  DeferredOrder,
  type March,
  Settler,
} from '../../components/index.js';
import { assertNever } from '../../core/brand.js';
import type { World } from '../../ecs/world.js';
import type { System, SystemContext } from '../context.js';
import { atomicHoldsSettler } from '../settlers/atomics/busy.js';
import { orderOpenChest } from './chests.js';
import { keepingOrderQueue } from './guards.js';
import { orderClaimAnimal } from './livestock.js';
import { moveUnit, sendUnit } from './movement.js';
import { joinQueuedPoints, orderAttackMove } from './patrol.js';
import { placeSignpost } from './signposts.js';
import { setJob } from './work/index.js';

/**
 * Re-dispatch each order parked behind a non-interruptible atomic once that atomic is gone. Scheduled
 * directly after the atomic system, so a completing swing frees the settler and its parked order takes
 * effect the same tick, before any drive could see the gap and re-task it.
 *
 * The command replays through its ordinary handler, which re-validates against the current world, so a
 * target that died while the order sat parked skips exactly like fresh bad input. The orders queued behind
 * it since stay queued.
 */
export const deferredOrderSystem: System = (world, ctx) => {
  // Re-dispatch follows the DeferredOrder store's insertion order - park order, mirroring command FIFO.
  for (const e of world.query(Settler, DeferredOrder)) {
    if (atomicHoldsSettler(world, e)) continue; // still acting - the order stays parked
    const origin = world.tryGet(e, AiOrder);
    const { command, scripted, march } = world.get(e, DeferredOrder);
    world.remove(e, DeferredOrder);
    keepingOrderQueue(world, e, () => {
      if (scripted === true && (command.kind === 'moveUnit' || command.kind === 'attackMoveUnit')) {
        sendUnit(world, ctx, e, command.x, command.y, {
          attackMove: command.kind === 'attackMoveUnit',
          march,
        });
      } else applyDeferredOrder(world, ctx, command, origin, march);
    });
    joinQueuedPoints(world, ctx, e);
  }
};

function applyDeferredOrder(
  world: World,
  ctx: SystemContext,
  command: DeferrableOrderCommand,
  origin?: AiOrderOrigin,
  march?: March,
): void {
  switch (command.kind) {
    case 'moveUnit':
      moveUnit(world, ctx, command, origin, march);
      return;
    case 'attackMoveUnit':
      orderAttackMove(world, ctx, command, origin, march);
      return;
    case 'setJob':
      setJob(world, ctx, command);
      return;
    case 'placeSignpost':
      placeSignpost(world, ctx, command, origin);
      return;
    case 'openChest':
      orderOpenChest(world, ctx, command);
      return;
    case 'claimAnimal':
      orderClaimAnimal(world, ctx, command);
      return;
    default:
      assertNever(command);
  }
}
