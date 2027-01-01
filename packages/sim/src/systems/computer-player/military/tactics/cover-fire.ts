import { Building, Health, Settler } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import { homeSettlers } from '../../../ai-shared/home-roster.js';
import { threatWatchNodes } from '../../../ai-shared/military/defence/index.js';
import { garrisonSlots } from '../../../ai-shared/military/defence/posts.js';
import { postedBowRate } from '../../../ai-shared/military/points.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../../context.js';
import { houseNationOf, shelterCapacityOf, sheltersOnAlarm } from '../../../readviews/index.js';
import { assignedWorkers } from '../../../stores/assigned-workers.js';
import { shelterRate } from '../assault-cost.js';

/** The fire the seat's own houses and towers bring to a fight. */
export interface CoverFire {
  /** The damage a minute they land at `at` with the town's people inside. */
  at(at: HalfCellNode): number;
}

/** The {@link CoverFire} of the seat's `owned` buildings, its people spread evenly over their shelters. Costs its
 *  buildings and its people. */
export function coverFireOf(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): CoverFire {
  const { content } = ctx;
  const houses: { at: HalfCellNode; reach: number; nation: number | undefined; room: number; men: number }[] =
    [];
  let room = 0;
  for (const e of owned) {
    const building = world.get(e, Building);
    const shelter = shelterCapacityOf(content, building.buildingType);
    if (shelter === 0 || !isBuilt(world, e) || (world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) continue;
    const at = anchorNodeOf(world, e);
    if (at === null) continue;
    const nation = houseNationOf(content, building);
    const men = garrisonSlots(world, ctx, e).size > 0 ? assignedWorkers(world, e).length : 0;
    houses.push({ at, reach: threatWatchNodes(ctx, nation), nation, room: shelter, men });
    room += shelter;
  }
  let people = 0;
  for (const e of homeSettlers(world, ctx, player)) {
    if (sheltersOnAlarm(content, world.get(e, Settler).jobType)) people++;
  }
  const inside = Math.min(room, people);
  const shooting = houses.map(({ at, reach, nation, room: beds, men }) => ({
    at,
    reach,
    fire:
      shelterRate(content, nation, Math.floor((beds * inside) / Math.max(1, room))) +
      men * postedBowRate(content),
  }));
  return {
    at: (at) =>
      shooting.reduce((sum, house) => (hexDistance(house.at, at) <= house.reach ? sum + house.fire : sum), 0),
  };
}
