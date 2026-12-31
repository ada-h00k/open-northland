import type { BuildingType } from '@open-northland/data';
import { Building, UnderConstruction } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import { FOOD_GROWS_FROM_TICKS } from '../../game-phase.js';
import { foodRunsShort } from '../../workforce/food.js';
import { makesTooLittle } from '../../workforce/shortfall.js';
import { postsFilled } from '../../workforce/staffing-rows.js';

/**
 * Whether the seat needs one more house of `type` beside those of its `counted` tiers it owns. Owner ruling:
 * one house with its whole crew first, another only once that one falls short. So none of them is rising, each
 * has a man at every post, the porter's too, and together they make too little ({@link makesTooLittle}) while the
 * food runs short.
 */
export function copyNeeded(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  type: BuildingType,
  counted: ReadonlySet<number>,
): boolean {
  if (ctx.tick < FOOD_GROWS_FROM_TICKS || !foodRunsShort(world, ctx, player, owned)) return false;
  const { buildings } = contentIndex(ctx.content);
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    const copy = buildings.get(world.get(e, Building).buildingType);
    if (copy === undefined || !counted.has(copy.typeId)) continue;
    if (world.has(e, UnderConstruction) || !postsFilled(world, ctx, e, copy)) return false;
  }
  return makesTooLittle(world, ctx, player, owned, type);
}
