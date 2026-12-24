import { jobCanPray } from '@open-northland/data';
import { DeferredOrder, needsEnabled, SettlerNeeds } from '../../../components/index.js';
import { ZERO } from '../../../core/fixed.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { carriesNeeds, NEED_DRIVE_THRESHOLD, needLevel } from '../../lifecycle/needs/index.js';
import { ATOMIC_EVENT_CHANNEL, atomicClipName, atomicEventChannelDelta } from '../../readviews/animations.js';
import { settlerIdentity } from '../../readviews/index.js';

/** Whether a waiting order, hunger or fatigue ends the kneeling `entity` would go on with. */
export function calledFromKnees(world: World, ctx: SystemContext, entity: Entity): boolean {
  if (world.has(entity, DeferredOrder)) return true;
  if (!needsEnabled(world) || !carriesNeeds(world, ctx.content, entity)) return false;
  const needs = world.get(entity, SettlerNeeds);
  return (
    needLevel(needs, 'hunger', ctx.tick) >= NEED_DRIVE_THRESHOLD ||
    needLevel(needs, 'fatigue', ctx.tick) >= NEED_DRIVE_THRESHOLD
  );
}

/** Deliberate rule: a prayer visit fills the reserve, repeating its clip without a trip through work.
 * Higher-priority needs and orders can end the visit; a clip that cannot help must not hold it forever. */
export function continuesPrayer(world: World, ctx: SystemContext, entity: Entity, atomicId: number): boolean {
  if (
    !needsEnabled(world) ||
    !carriesNeeds(world, ctx.content, entity) ||
    calledFromKnees(world, ctx, entity)
  )
    return false;
  if (world.get(entity, SettlerNeeds).piety <= ZERO) return false;
  const settler = settlerIdentity(world, ctx.content, entity);
  if (!jobCanPray(ctx.content.jobs, settler.jobType)) return false;
  const clip = atomicClipName(ctx.content, settler, atomicId);
  return clip !== undefined && atomicEventChannelDelta(ctx.content, clip, ATOMIC_EVENT_CHANNEL.PIETY) > 0;
}
