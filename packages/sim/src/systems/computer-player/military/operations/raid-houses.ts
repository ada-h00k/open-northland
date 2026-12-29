import { footprintCellDx } from '@open-northland/data';
import { Building } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { ALARM_MARGIN_NODES, threatWatchNodes } from '../../../ai-shared/military/defence/threat.js';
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

// The houses of an enemy town that shoot at a raid and take its people in on alarm: the ground a raid keeps
// off, and where it shows itself instead (owner ruling: a town on alarm does not work, so a raid that only
// sets the alarm off has done its job). A house rings a step before its bow reaches, so a band on that step
// keeps the people indoors and stands unhurt. Every figure is authored.

/** The step to spare a band keeps past a house's bow, in map points. */
const FIRE_MARGIN_NODES = 1;
/** Where the men of a band sent to one node stand about it, in half-cell nodes (observed). */
const BAND_STAND = [
  [0, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
] as const;
/** The directions a house is walked up to from, spread evenly, and the steps one is measured in. */
const SHOW_RAYS = [
  [32, 0],
  [30, 12],
  [23, 23],
  [12, 30],
  [0, 32],
  [-12, 30],
  [-23, 23],
  [-30, 12],
  [-32, 0],
  [-30, -12],
  [-23, -23],
  [-12, -30],
  [0, -32],
  [12, -30],
  [23, -23],
  [30, -12],
] as const;
const RAY_STEPS = 32;

/** An enemy house with a defence mode, as the seat believes it stands. */
export interface AlarmHouse {
  readonly entity: Entity;
  readonly owner: number;
  /** How many people its alarm takes from their work. */
  readonly places: number;
  readonly at: HalfCellNode;
  readonly walls: readonly HalfCellNode[];
  /** How far its farthest wall stands from its anchor. */
  readonly span: number;
  /** How far from its walls a band keeps: a tower shoots as far as an archer on it. */
  readonly fire: number;
  /** How near its walls an enemy sets off its alarm. */
  readonly ring: number;
}

/** A place a raid shows itself at, and how many people the alarm it sets off takes from their work. */
export interface ShowSpot {
  readonly at: HalfCellNode;
  /** The house it steps up to that takes in the most people. */
  readonly house: Entity;
  readonly places: number;
}

/** The houses of `owner` with a defence mode, as `seat` believes they stand. Costs his believed buildings. */
export function alarmHousesOf(world: World, ctx: SystemContext, seat: number, owner: number): AlarmHouse[] {
  const { seen, remembered } = believedBuildings(world, ctx, seat, owner);
  const houses: AlarmHouse[] = [];
  for (const e of seen) {
    const building = world.get(e, Building);
    const at = anchorNodeOf(world, e);
    if (at !== null && isBuilt(world, e))
      houses.push(...alarmHouse(ctx, e, owner, building.buildingType, at, building));
  }
  const nation = seatNation(world, owner);
  for (const { entity, buildingType, hx, hy } of remembered) {
    const look = placingHouse(ctx.content, buildingType, nation ?? 0);
    houses.push(...alarmHouse(ctx, entity, owner, buildingType, { hx, hy }, look));
  }
  return houses;
}

/** The {@link AlarmHouse} a house of `type` anchored on `at` makes, none for one without a defence mode. */
function alarmHouse(
  ctx: SystemContext,
  entity: Entity,
  owner: number,
  type: number,
  at: HalfCellNode,
  look: HouseKey,
): AlarmHouse[] {
  const places = shelterCapacityOf(ctx.content, type);
  const tower = buildingCombatClass(ctx, type) === 'tower';
  if (places === 0 && !tower) return [];
  const bow = threatWatchNodes(ctx, houseNationOf(ctx.content, look));
  const cells = houseFootprintOf(ctx.content, look)?.blocked ?? [];
  const walls =
    cells.length === 0
      ? [at]
      : cells.map((cell) => ({ hx: at.hx + footprintCellDx(at.hy, cell), hy: at.hy + cell.dy }));
  const span = Math.max(...walls.map((wall) => hexDistance(wall, at)));
  const fire = (tower ? postedBowReach(ctx.content, bow) : bow) + FIRE_MARGIN_NODES;
  return [{ entity, owner, places, at, walls, span, fire, ring: bow + ALARM_MARGIN_NODES }];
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

/** The spots a band may show itself at to `owner`: on `land`, no man of it in the bow's reach of any of
 *  `houses` and one where the alarm of one of his rings. Whether he sees the band there the seat cannot
 *  know: a town has people and houses all round its headquarters. Costs per house of his {@link SHOW_RAYS}
 *  spots against all `houses`. */
export function showSpots(
  terrain: TerrainGraph,
  houses: readonly AlarmHouse[],
  owner: number,
  land: number,
): ShowSpot[] {
  const spots: ShowSpot[] = [];
  const his = houses.filter((house) => house.owner === owner);
  for (const house of his) {
    if (house.fire > house.ring) continue;
    for (const [dx, dy] of SHOW_RAYS) {
      const at = rimSpot(house, dx, dy);
      if (at === null || at.hx < 0 || at.hy < 0 || at.hx >= terrain.width || at.hy >= terrain.height)
        continue;
      const node = terrain.nodeAt(at.hx, at.hy);
      if (!terrain.isWalkable(node) || terrain.componentOf(node) !== land) continue;
      const men = bandAt(at);
      if (houses.some((other) => anyWithin(other, men, other.fire - FIRE_MARGIN_NODES))) continue;
      let places = 0;
      let first = house;
      for (const other of his) {
        if (!anyWithin(other, men, other.ring)) continue;
        places += other.places;
        if (other.places > first.places) first = other;
      }
      if (places > 0) spots.push({ at, house: first.entity, places });
    }
  }
  return spots;
}

function bandAt(at: HalfCellNode): HalfCellNode[] {
  return BAND_STAND.map(([dx, dy]) => ({ hx: at.hx + dx, hy: at.hy + dy }));
}

function anyWithin(house: AlarmHouse, men: readonly HalfCellNode[], reach: number): boolean {
  return men.some((man) => wallsWithin(house, man, reach));
}

/** The first spot out from `house` along a ray that has no man of a band inside where it rings. */
function rimSpot(house: AlarmHouse, dx: number, dy: number): HalfCellNode | null {
  const inside = house.ring - 1;
  for (let step = inside; step <= 2 * inside; step++) {
    const at = {
      hx: house.at.hx + Math.trunc((dx * step) / RAY_STEPS),
      hy: house.at.hy + Math.trunc((dy * step) / RAY_STEPS),
    };
    if (!anyWithin(house, bandAt(at), inside)) return at;
  }
  return null;
}
