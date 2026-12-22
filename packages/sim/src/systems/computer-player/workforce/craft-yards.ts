import { Building, UnderConstruction } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { hexDistance } from '../../../nav/halfcell.js';
import { everyBuildingOf } from '../../ai-shared/home-roster.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { vehicleSiteRings } from '../../footprint/index.js';
import { vehicleHouseOfGood } from '../../readviews/index.js';

/** A workshop operator as his vehicle yards see him: every good his workplace makes and those he works. */
export interface YardHand {
  readonly workplace: Entity;
  readonly makes: readonly number[];
  readonly works: readonly number[];
}

/**
 * Tear down each vehicle yard whose vehicle none of the `hands` in its reach works any more (authored). A
 * crew that launches a seat's last wanted vehicle opens the next yard at once, before this decision takes
 * the vehicle off its list, and the empty yard would keep its ground or shore for good. A yard no hand in
 * reach could work waits for its next crew. The delivered material is left on the ground.
 */
export function abandonedYardOrders(
  world: World,
  ctx: SystemContext,
  player: number,
  hands: readonly YardHand[],
): PlayerCommand[] {
  const index = contentIndex(ctx.content);
  const commands: PlayerCommand[] = [];
  for (const site of everyBuildingOf(world, player)) {
    if (!world.has(site, UnderConstruction)) continue;
    const house = index.buildings.get(world.get(site, Building).buildingType);
    const at = anchorNodeOf(world, site);
    if (house?.vehicleType === undefined || at === null) continue;
    const isYardGood = (good: number): boolean => vehicleHouseOfGood(ctx.content, good) === house.typeId;
    const near = hands.filter(({ workplace, makes }) => {
      const centre = anchorNodeOf(world, workplace);
      return makes.some(isYardGood) && centre !== null && hexDistance(centre, at) < vehicleSiteRings(house);
    });
    if (near.length > 0 && !near.some(({ works }) => works.some(isYardGood)))
      commands.push({ kind: 'demolish', building: site });
  }
  return commands;
}
