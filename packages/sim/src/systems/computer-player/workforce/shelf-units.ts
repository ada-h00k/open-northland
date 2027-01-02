import { Building } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { wantedInputsOf } from '../../stores/index.js';

/** The units of `good` the shelves of the standing houses of `owned` that work it up hold. */
export function shelvesTaking(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  good: number,
): number {
  const { stockSlotCapacityByBuilding } = contentIndex(ctx.content);
  let units = 0;
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    if (!isBuilt(world, e)) continue;
    if (!wantedInputsOf(world, ctx, e).some((input) => input.goodType === good)) continue;
    units += stockSlotCapacityByBuilding.get(world.get(e, Building).buildingType)?.get(good) ?? 0;
  }
  return units;
}
