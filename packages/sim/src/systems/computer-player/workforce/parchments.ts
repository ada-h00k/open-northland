import {
  assistantExperienceLimit,
  Building,
  Carrying,
  Equipment,
  JobAssignment,
  Settler,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeSettlers } from '../../ai-shared/home-roster.js';
import { onErrand } from '../../ai-shared/military/errand.js';
import { greenestFirst } from '../../ai-shared/workforce/experience.js';
import type { SystemContext } from '../../context.js';
import { settlerUnderExperienceLimit } from '../../progression/raise-limit.js';
import { mayChangeEquipment } from '../../readviews/index.js';
import { equipFetchesHeld } from '../../settlers/drives/equip-fetches.js';
import { learnsAtWork } from '../../settlers/planner/assistant-grants.js';
import { seatBaseOf } from '../base.js';
import { stockReachedFrom } from '../military/outfit.js';
import { isOperatorSlot } from './operator-slot.js';

/**
 * Equip orders handing the seat's parchments, the goods that raise experience, to the men they pay most
 * with: the workshops' craftsmen first, whose every percent is output while a gatherer's or a builder's only
 * quickens his strokes, and in either group the least experienced first, whom a work teaches most. The
 * assistant's own hand-out gives one to whoever asks first. A man on an errand, with a load the order would
 * drop, or `commanded` otherwise this decision waits for a later unit.
 */
export function parchmentOrders(
  world: World,
  ctx: SystemContext,
  player: number,
  commanded: ReadonlySet<Entity>,
): PlayerCommand[] {
  const good = ctx.content.goods.find((g) => g.equip?.experienceGainPct !== undefined)?.typeId;
  const base = seatBaseOf(world, ctx, player);
  if (good === undefined || base === null) return [];
  const underway = equipFetchesHeld(world).get(player)?.get(good) ?? 0;
  const units = (stockReachedFrom(world, ctx, player, base)?.units(good) ?? 0) - underway;
  if (units <= 0) return [];
  const limit = assistantExperienceLimit(world, player);
  const crafts: Entity[] = [];
  const others: Entity[] = [];
  for (const e of homeSettlers(world, ctx, player)) {
    if (!commanded.has(e) && takesParchment(world, ctx, e, good, limit))
      (worksHouse(world, ctx, e) ? crafts : others).push(e);
  }
  return [...greenestFirst(world, ctx, crafts), ...greenestFirst(world, ctx, others)]
    .slice(0, units)
    .map((entity) => {
      const slot = world.tryGet(entity, Equipment)?.misc.indexOf(null) ?? 0;
      return { kind: 'equipGood', entity, group: 'misc', slot, goodType: good };
    });
}

/** Whether `e` is a worker under the seat's experience `limit` who carries none, has a place for one, and is
 *  free to fetch it. */
function takesParchment(world: World, ctx: SystemContext, e: Entity, good: number, limit: number): boolean {
  const { jobType } = world.get(e, Settler);
  if (jobType === null || !learnsAtWork(ctx.content, jobType) || !mayChangeEquipment(world, e)) return false;
  if (onErrand(world, e) || world.has(e, Carrying)) return false;
  const bag = world.tryGet(e, Equipment)?.misc;
  if (bag !== undefined && (!bag.includes(null) || bag.some((slot) => slot?.goodType === good))) return false;
  return settlerUnderExperienceLimit(world, ctx, e, jobType, limit);
}

/** Whether `e` works the recipes of a workplace ({@link isOperatorSlot}). */
function worksHouse(world: World, ctx: SystemContext, e: Entity): boolean {
  const house = world.tryGet(e, JobAssignment)?.workplace;
  const building = house === undefined ? undefined : world.tryGet(house, Building);
  const type = building && contentIndex(ctx.content).buildings.get(building.buildingType);
  const { jobType } = world.get(e, Settler);
  return type?.kind === 'workplace' && jobType !== null && isOperatorSlot(ctx, type, jobType);
}
