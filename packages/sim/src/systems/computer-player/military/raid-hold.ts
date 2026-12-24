import { aiControlEntity, ComputerStrategy } from '../../../components/index.js';
import type { World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { enemyGroundOf, raidersOffEnemyGround, seatRaiders } from '../../ai-shared/military/defence/index.js';
import { raidersNearAny } from '../../ai-shared/military/defence/threat.js';
import { marchingMen } from '../../ai-shared/military/settlement-defence.js';
import type { SystemContext } from '../../context.js';
import { computerProfileOf, type Share } from '../difficulty.js';
import { ordersFor } from '../strategy/military.js';
import { holdAreaOf } from './operations/hold-area.js';
import { armyPointsOf, unitPoints } from './points.js';

// Whether a raid on the settlement calls the marching wave home. The posture review puts a seat on the defence
// for any raid (`strategy/military.ts`); a wave of 120 men was seen turning back for three raiders.

/** Each man of the home army counts once, posted in a tower or not. */
const COUNTED_ONCE = 1;

/**
 * The launch edge under which the seat's marching wave goes on although a raid put the seat on the defence:
 * while the men not marching, tower garrisons included, outweigh the raiders about the town. Null when the
 * raid is heavier, and when a stronger enemy, a forecast attack or an area to hold keeps the army home anyway.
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
  const { plan, evidence } = military;
  if (!evidence.includes('underAttack') || !evidence.includes('ratioReached')) return null;
  if (evidence.includes('outmatched') || evidence.includes('forecastThreat')) return null;
  if (holdAreaOf(ctx, player) !== null) return null;
  if (!homeOutweighsRaid(world, ctx, terrain, player)) return null;
  return ordersFor(plan, 'attack').launchRatio;
}

/** Whether the seat's men not marching, tower garrisons included, outweigh the raiders about its town. */
function homeOutweighsRaid(world: World, ctx: SystemContext, terrain: TerrainGraph, player: number): boolean {
  const owned = homeBuildings(world, ctx, player);
  const raiders = raidersOffEnemyGround(
    enemyGroundOf(world, ctx, terrain, player, owned),
    seatRaiders(world, ctx, terrain, player),
  );
  let raid = 0;
  for (const { entity } of raidersNearAny(world, ctx, terrain, owned, raiders)) {
    raid += unitPoints(world, ctx, entity);
  }
  const marching = marchingMen(world, player, true);
  const home = armyPointsOf(
    world,
    ctx,
    player,
    COUNTED_ONCE,
    () => false,
    (e) => !marching.has(e),
  );
  return home.points > raid;
}
