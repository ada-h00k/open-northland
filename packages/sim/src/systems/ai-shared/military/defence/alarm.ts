import { Building, DefenceMode } from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import { houseNationOf, shelterCapacityOf } from '../../../readviews/index.js';
import { isBuilt } from '../../seat-roster.js';
import type { EnemyGround } from './enemy-ground.js';
import {
  ALARM_MARGIN_NODES,
  ALARM_STAND_DOWN_MARGIN_NODES,
  type Raider,
  raidersNearAny,
  type Shooter,
  threatWatchNodes,
  type VehicleThreats,
  watchBandOf,
} from './threat.js';
import { gaugeDistanceWithin, wallGaugeOf } from './walls.js';

/** The most enemy fighters about a settlement that make a light raid (authored): a raid band and one more. */
export const LIGHT_RAID_MEN = 5;

/** How many fewer it takes to count as light again while a house rings (authored): one raider down or out of
 *  sight does not open the doors under the others. */
const LIGHT_RAID_MEN_MARGIN = 1;

/** How much deeper than the alarm's own band a light raid stands before a seat that keeps `working` under it
 *  rings, in map points (authored): within the bow the people indoors shoot with, so a few men who only show
 *  themselves at its edge empty no workshop. */
export const LIGHT_RAID_DEPTH_NODES = 3;

/** Ring and unring the seat's shelters: defence mode goes up on every standing shelter a raider has closed
 *  inside its {@link watchBandOf} ({@link closedOn}), an armed ship inside its plain watch or a crewed
 *  catapult inside its {@link siegeBandOf}, each measured from the shelter's walls, and comes down once the
 *  last one is out. A seat that keeps `working` rings for a raid of {@link LIGHT_RAID_MEN} at most only
 *  once it stands {@link LIGHT_RAID_DEPTH_NODES} inside that band; its soldiers go out from the whole one. */
export function alarmOrders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  owned: readonly Entity[],
  raiders: readonly Raider[],
  vehicles: VehicleThreats,
  enemyGround: EnemyGround,
  working: boolean,
): PlayerCommand[] {
  const commands: PlayerCommand[] = [];
  const near = raidersNearAny(world, ctx, terrain, owned, raiders);
  for (let i = 0; i < owned.length; i++) {
    const e = owned[i] as Entity;
    const building = world.get(e, Building);
    if (shelterCapacityOf(ctx.content, building.buildingType) === 0) continue;
    const up = world.has(e, DefenceMode);
    const light = near.length <= LIGHT_RAID_MEN - (up ? LIGHT_RAID_MEN_MARGIN : 0);
    const depth = working && light ? LIGHT_RAID_DEPTH_NODES : 0;
    const threatened =
      isBuilt(world, e) &&
      ((near.length > 0 && closedOn(world, ctx, terrain, e, near, enemyGround, depth)) ||
        shipOff(world, ctx, terrain, e, vehicles.ships) ||
        siegeOff(world, ctx, terrain, e, vehicles.siege));
    if (threatened === up) continue;
    commands.push({ kind: 'setDefenceMode', building: e, enabled: threatened });
  }
  return commands;
}

/** Whether a raider stands `depth` inside `shelter`'s band ({@link watchBandOf} - the hysteresis lives
 *  there), or, for one on `enemyGround`, whom nobody goes out at, inside its plain watch: past it nothing
 *  indoors shoots him, so a man idling in his own town would hold this one in cover. */
function closedOn(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  shelter: Entity,
  raiders: readonly Raider[],
  enemyGround: EnemyGround,
  depth: number,
): boolean {
  const band = watchBandOf(world, ctx, shelter) - depth;
  const watch = threatWatchNodes(ctx, houseNationOf(ctx.content, world.get(shelter, Building))) - depth;
  const gauge = wallGaugeOf(world, ctx, terrain, shelter);
  // Reachability is not asked: a bow across a river still puts arrows in the street.
  return raiders.some((raider) => {
    if (gaugeDistanceWithin(terrain, gauge, band, raider.x, raider.y) === null) return false;
    return (
      gaugeDistanceWithin(terrain, gauge, watch, raider.x, raider.y) !== null ||
      !enemyGround.holds(raider.x, raider.y)
    );
  });
}

/**
 * Whether an armed ship lies inside `shelter`'s plain watch, out from its walls. No sortie can answer a
 * ship, so the stand-down margin of {@link watchBandOf} would hold the town in cover for as long as one
 * rode at anchor past its own reach.
 */
function shipOff(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  shelter: Entity,
  ships: readonly Shooter[],
): boolean {
  if (ships.length === 0) return false;
  const watch = threatWatchNodes(ctx, houseNationOf(ctx.content, world.get(shelter, Building)));
  const gauge = wallGaugeOf(world, ctx, terrain, shelter);
  return ships.some((ship) => gaugeDistanceWithin(terrain, gauge, watch, ship.x, ship.y) !== null);
}

/**
 * Whether a crewed catapult lies inside `shelter`'s siege band, out from its walls, which the catapult
 * aims at: the farther of the house bow's reach and the catapult's own, plus {@link ALARM_MARGIN_NODES},
 * widened by {@link ALARM_STAND_DOWN_MARGIN_NODES} while the alarm stands.
 */
function siegeOff(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  shelter: Entity,
  siege: readonly Shooter[],
): boolean {
  if (siege.length === 0) return false;
  const watch = threatWatchNodes(ctx, houseNationOf(ctx.content, world.get(shelter, Building)));
  const standDown = world.has(shelter, DefenceMode) ? ALARM_STAND_DOWN_MARGIN_NODES : 0;
  const gauge = wallGaugeOf(world, ctx, terrain, shelter);
  return siege.some(
    (catapult) =>
      gaugeDistanceWithin(
        terrain,
        gauge,
        siegeBandOf(watch, catapult.reach) + standDown,
        catapult.x,
        catapult.y,
      ) !== null,
  );
}

/** How close a catapult of `reach` comes before a shelter watching `watch` nodes rings. */
function siegeBandOf(watch: number, reach: number): number {
  return Math.max(watch, reach) + ALARM_MARGIN_NODES;
}
