import { hexDistanceBetween } from '@open-northland/data';
import { Building, Damaged, fightsPlayer, Health, MAX_PLAYERS } from '../../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../../core/loop.js';
import type { Entity, World } from '../../../../ecs/world.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import { houseNationOf, shelterCapacityOf } from '../../../readviews/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { playerSeesNode } from '../../../vision/gates.js';
import { everyBuildingOf } from '../../home-roster.js';
import { isBuilt } from '../../seat-roster.js';
import { type Raider, raidOnTheSettlement, seatRaiders, sightOf, threatWatchNodes } from './threat.js';
import { wallSpanOf } from './walls.js';

// Towns can stand so close that one's edge lies in the other's watch band. An enemy soldier idling in his
// own town is then no raid: the men sent out at him one by one die under his town's bows. One razing an outer
// farm is a raid, even with a tower of his own at his back. Authored rule.

/** How long after its last hit a building counts as under attack (authored). */
const UNDER_ATTACK_TICKS = 10 * TICKS_PER_SECOND;

/** The ground an enemy town's bows hold, as a seat sees it. */
export interface EnemyGround {
  /** Whether `(x, y)` lies in the reach of an enemy house that can take defence mode, and nearer to it than
   *  to any such house of the seat's own or any building of its under attack. */
  holds(x: number, y: number): boolean;
  /** Whether `(x, y)` lies in the reach of such an enemy house, whatever of the seat's own stands nearer: no
   *  place for its men to idle, who go at the house and die under its bows. */
  reaches(x: number, y: number): boolean;
}

interface Spot {
  readonly x: number;
  readonly y: number;
}

interface Stronghold extends Spot {
  readonly reach: number;
}

export const NO_ENEMY_GROUND: EnemyGround = { holds: () => false, reaches: () => false };

/** The {@link EnemyGround} round `player`, whose standing buildings are `owned`. A computer seat counts only
 *  the enemy houses whose spot it sees ({@link sightOf}). Costs the enemies' buildings, read on the first
 *  spot asked about, so ask within the decision that made it. */
export function enemyGroundOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
): EnemyGround {
  const theirStrongholds = (): Stronghold[] => {
    const sight = sightOf(world, ctx, player);
    const seen: Stronghold[] = [];
    for (let other = 0; other < MAX_PLAYERS; other++) {
      if (other === player || !fightsPlayer(world, player, other)) continue;
      for (const house of strongholdsOf(world, ctx, terrain, everyBuildingOf(world, other)))
        if (sight === null || playerSeesNode(sight, player, house.x, house.y)) seen.push(house);
    }
    return seen;
  };
  let theirs: Stronghold[] | undefined;
  let ours: Spot[] | undefined;
  return {
    reaches: (x, y) => {
      theirs ??= theirStrongholds();
      return theirs.some((house) => hexDistanceBetween(house.x, house.y, x, y) <= house.reach);
    },
    holds: (x, y) => {
      theirs ??= theirStrongholds();
      let nearest = Number.POSITIVE_INFINITY;
      for (const house of theirs) {
        const distance = hexDistanceBetween(house.x, house.y, x, y);
        if (distance <= house.reach && distance < nearest) nearest = distance;
      }
      if (nearest === Number.POSITIVE_INFINITY) return false;
      ours ??= [...strongholdsOf(world, ctx, terrain, owned), ...underAttack(world, ctx, terrain, owned)];
      return !ours.some((house) => hexDistanceBetween(house.x, house.y, x, y) <= nearest);
    },
  };
}

/** Where the seat's `buildings` hit within {@link UNDER_ATTACK_TICKS} stand. */
function underAttack(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  buildings: readonly Entity[],
): Spot[] {
  return buildings.flatMap((e) => {
    const hitAt = world.tryGet(e, Damaged)?.lastHitTick ?? null;
    if (hitAt === null || ctx.tick - hitAt > UNDER_ATTACK_TICKS) return [];
    const at = entityNode(world, terrain, e);
    return [{ x: terrain.xOf(at), y: terrain.yOf(at) }];
  });
}

function strongholdsOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  buildings: readonly Entity[],
): Stronghold[] {
  const found: Stronghold[] = [];
  for (const e of buildings) {
    const building = world.get(e, Building);
    if (shelterCapacityOf(ctx.content, building.buildingType) === 0 || !isBuilt(world, e)) continue;
    if ((world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) continue;
    const at = entityNode(world, terrain, e);
    const reach =
      threatWatchNodes(ctx, houseNationOf(ctx.content, building)) + wallSpanOf(world, ctx, terrain, e);
    found.push({ x: terrain.xOf(at), y: terrain.yOf(at), reach });
  }
  return found;
}

/** The `raiders` a computer seat goes out at: those not standing on `ground`. */
export function raidersOffEnemyGround(ground: EnemyGround, raiders: readonly Raider[]): readonly Raider[] {
  return raiders.filter((raider) => !ground.holds(raider.x, raider.y));
}

/** The raid on a computer seat's settlement it can answer ({@link raidOnTheSettlement}), or null. */
export function answerableRaid(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
): Raider | null {
  const raiders = seatRaiders(world, ctx, terrain, player);
  const raid = raidOnTheSettlement(world, ctx, terrain, owned, raiders);
  if (raid === null) return null;
  const ground = enemyGroundOf(world, ctx, terrain, player, owned);
  return raidOnTheSettlement(world, ctx, terrain, owned, raidersOffEnemyGround(ground, raiders));
}
