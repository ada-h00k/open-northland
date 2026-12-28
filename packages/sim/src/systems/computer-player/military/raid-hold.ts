import { aiControlEntity, ComputerStrategy } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { holdAreaOf } from '../../ai-shared/hold-ground.js';
import { colonyGarrisons, homeBuildings } from '../../ai-shared/home-roster.js';
import { enemyGroundOf, raidersOffEnemyGround, seatRaiders } from '../../ai-shared/military/defence/index.js';
import { raidersNearAny } from '../../ai-shared/military/defence/threat.js';
import { marchingMen } from '../../ai-shared/military/settlement-defence.js';
import type { SystemContext } from '../../context.js';
import { computerProfileOf, type Share } from '../difficulty.js';
import { holdsAttackEdge, ordersFor, seatBides } from '../strategy/military.js';
import { armyPointsOf, COUNTED_ONCE, unitPoints } from './points.js';

// Whether a raid on the settlement keeps the army from its wave. The posture review puts a seat on the defence
// for any raid (`strategy/military.ts`); a wave of 120 men was seen turning back for three raiders, and an army
// of 90 never gathering for one under raids of two and three.

/** A raid of up to one part in this many of the seat's own points is no reason to call a wave home
 *  (authored): the wave takes his town while he burns a few houses under the towers and the shelters' bows. */
const LIGHT_RAID_DIVISOR = 4;

/**
 * The launch edge under which the seat's wave goes on, or its army goes on gathering for one, although a raid
 * put the seat on the defence: while the men not marching, tower garrisons included, outweigh the raiders
 * about the town, or the raiders are few beside the whole army ({@link LIGHT_RAID_DIVISOR}). Null when the
 * raid is heavier, and when a stronger enemy, a forecast attack, an area to hold or its nation's wait past the
 * peace keeps the army home anyway.
 */
export function raidedWaveRatio(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
): Share | null {
  if (!computerProfileOf(world, player).army.assault.leavesLightRaids) return null;
  const carrier = aiControlEntity(world, player);
  const military = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.military;
  if (military === undefined) return null;
  if (!holdsAttackEdge(military)) return null;
  if (holdAreaOf(world, ctx, player) !== null || seatBides(world, ctx, player)) return null;
  if (!lightlyRaided(world, ctx, terrain, player)) return null;
  return ordersFor(military.plan, 'attack').launchRatio;
}

/** Whether nothing but a light raid ({@link raidIsLight}) keeps the seat on the defence: no stronger enemy and
 *  no forecast attack. */
export function lightlyRaided(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
): boolean {
  const carrier = aiControlEntity(world, player);
  const evidence = carrier === null ? [] : (world.tryGet(carrier, ComputerStrategy)?.military.evidence ?? []);
  if (!evidence.includes('underAttack')) return false;
  if (evidence.includes('outmatched') || evidence.includes('forecastThreat')) return false;
  return raidIsLight(world, ctx, terrain, player);
}

/** Whether the raiders about the seat's town are few beside its army, or outweighed by its men not marching,
 *  tower garrisons included and those of its colonies not. */
function raidIsLight(world: World, ctx: SystemContext, terrain: TerrainGraph, player: number): boolean {
  const owned = homeBuildings(world, ctx, player);
  const raiders = raidersOffEnemyGround(
    enemyGroundOf(world, ctx, terrain, player, owned),
    seatRaiders(world, ctx, terrain, player),
  );
  let raid = 0;
  for (const { entity } of raidersNearAny(world, ctx, terrain, owned, raiders)) {
    raid += unitPoints(world, ctx, entity);
  }
  const colonies = new Set(colonyGarrisons(world, player));
  const pointsBut = (away: ReadonlySet<Entity>): number =>
    armyPointsOf(
      world,
      ctx,
      player,
      COUNTED_ONCE,
      () => false,
      (e) => !away.has(e),
    ).points;
  if (raid * LIGHT_RAID_DIVISOR <= pointsBut(colonies)) return true;
  return pointsBut(new Set([...marchingMen(world, player, true), ...colonies])) > raid;
}
