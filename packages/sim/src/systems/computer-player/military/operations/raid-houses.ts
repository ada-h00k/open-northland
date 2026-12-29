import { footprintCellDx } from '@open-northland/data';
import { Building } from '../../../../components/index.js';
import type { World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import { threatWatchNodes } from '../../../ai-shared/military/defence/threat.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import { postedBowReach } from '../../../conflict/tower-post.js';
import type { SystemContext } from '../../../context.js';
import { houseFootprintOf } from '../../../footprint/geometry.js';
import {
  buildingCombatClass,
  type HouseKey,
  houseNationOf,
  placingHouse,
  shelterCapacityOf,
} from '../../../readviews/index.js';
import { seatNation } from '../../herd.js';
import { believedBuildings } from '../../knowledge/intel/index.js';

// The houses of an enemy town that shoot at a raid: the ground it keeps off.

/** The step to spare a band keeps past a house's bow, in map points (authored). */
const FIRE_MARGIN_NODES = 1;

/** An enemy house with a defence mode, as the seat believes it stands. */
export interface AlarmHouse {
  readonly at: HalfCellNode;
  readonly walls: readonly HalfCellNode[];
  /** How far its farthest wall stands from its anchor. */
  readonly span: number;
  /** How far from its walls a band keeps: a tower shoots as far as an archer on it. */
  readonly fire: number;
}

/** The houses of `owner` with a defence mode, as `seat` believes they stand. Costs his believed buildings. */
export function alarmHousesOf(world: World, ctx: SystemContext, seat: number, owner: number): AlarmHouse[] {
  const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
  const houses: AlarmHouse[] = [];
  for (const e of seen) {
    const building = world.get(e, Building);
    const at = anchorNodeOf(world, e);
    if (at !== null && isBuilt(world, e))
      houses.push(...alarmHouse(ctx, building.buildingType, at, building));
  }
  const nation = seatNation(world, owner);
  for (const { buildingType, hx, hy } of remembered) {
    const look = placingHouse(ctx.content, buildingType, nation ?? 0);
    houses.push(...alarmHouse(ctx, buildingType, { hx, hy }, look));
  }
  return houses;
}

/** The {@link AlarmHouse} a house of `type` anchored on `at` makes, none for one without a defence mode. */
function alarmHouse(ctx: SystemContext, type: number, at: HalfCellNode, look: HouseKey): AlarmHouse[] {
  const tower = buildingCombatClass(ctx, type) === 'tower';
  if (shelterCapacityOf(ctx.content, type) === 0 && !tower) return [];
  const bow = threatWatchNodes(ctx, houseNationOf(ctx.content, look));
  const cells = houseFootprintOf(ctx.content, look)?.blocked ?? [];
  const walls =
    cells.length === 0
      ? [at]
      : cells.map((cell) => ({ hx: at.hx + footprintCellDx(at.hy, cell), hy: at.hy + cell.dy }));
  const span = Math.max(...walls.map((wall) => hexDistance(wall, at)));
  const fire = (tower ? postedBowReach(ctx.content, bow) : bow) + FIRE_MARGIN_NODES;
  return [{ at, walls, span, fire }];
}

/** Whether `at` lies in the reach of one of `houses`, {@link FIRE_MARGIN_NODES} to spare. */
export function underFire(houses: readonly AlarmHouse[], at: HalfCellNode): boolean {
  return houses.some((house) => inFire(house, at));
}

export function inFire(house: AlarmHouse, at: HalfCellNode): boolean {
  return wallsWithin(house, at, house.fire);
}

function wallsWithin({ at: anchor, span, walls }: AlarmHouse, at: HalfCellNode, reach: number): boolean {
  return hexDistance(anchor, at) <= reach + span && walls.some((wall) => hexDistance(wall, at) <= reach);
}
