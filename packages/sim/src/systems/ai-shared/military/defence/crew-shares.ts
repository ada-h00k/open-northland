import {
  aiControlEntity,
  ComputerStrategy,
  type MilitaryPlan,
  mapBriefOf,
} from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { computerProfileOf } from '../../../computer-player/difficulty.js';
import type { SystemContext } from '../../../context.js';
import { anchorNodeOf } from '../../node-geometry.js';
import { attackedSpots } from '../approach/attacked-spots.js';
import { dangerPct, detourOver, type EnemyRoad, enemyRoads } from '../approach/enemy-roads.js';
import { NODE_UNITS } from '../approach/start-ground.js';

/** How near a tower a spot lies that its archers defend, in hex nodes (authored): a posted bow's reach less
 *  the body of the tower. */
const COVERED_NODES = 24;

/**
 * The archers a hard seat keeps on its walls, per standing tower, by its war plan (authored round
 * `TOWER_GARRISON_ARCHERS`, the even crew): a man on a tower never marches, so a seat that lives by attacking
 * spares fewer and one that waits behind its walls more.
 */
const ARCHERS_PER_TOWER: Readonly<Record<MilitaryPlan, number>> = {
  aggressive: 2,
  harasser: 2,
  balanced: 3,
  defensive: 4,
};

/**
 * The men each standing tower of `towers` is to hold in a computer seat that `guardsRoads`
 * (`../../../computer-player/difficulty.ts`), the tower an enemy meets first, first (owner ruling: the places
 * most obvious to be attacked matter most): its archers fill one tower after another to its last post, since
 * an empty tower falls to a pair of men and a full one to no fewer than seventeen (measured), and the towers
 * at the back stay empty. A tower ranks by the attacks its ground saw lately ({@link attackedSpots}), then by
 * the danger of the roads that pass it ({@link enemyRoads}), farther out first. Null for any other seat, and
 * with no road by land and no attack to rank by.
 */
export function crewShares(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  towers: readonly { readonly tower: Entity; readonly posts: number }[],
): ReadonlyMap<Entity, number> | null {
  const carrier = aiControlEntity(world, player);
  if (carrier === null || !computerProfileOf(world, player).guardsRoads) return null;
  const plan = world.tryGet(carrier, ComputerStrategy)?.military?.plan ?? 'balanced';
  const attacked = attackedSpots(world, ctx, player, () => true);
  const start = mapBriefOf(world)?.seats.find((seat) => seat.player === player);
  const roads = start === undefined ? [] : enemyRoads(world, ctx, terrain, player, start);
  if (roads.length === 0 && attacked.length === 0) return null;
  const ranked = towers.map(({ tower, posts }) => {
    const at = anchorNodeOf(world, tower);
    let attacks = 0;
    for (const spot of attacked)
      if (at !== null && hexDistance(spot.node, at) <= COVERED_NODES) attacks += spot.attacks;
    return { tower, posts, attacks, danger: at === null ? 0 : roadDanger(terrain, roads, at) };
  });
  ranked.sort((a, b) => b.attacks - a.attacks || b.danger - a.danger || a.tower - b.tower);
  const shares = new Map<Entity, number>();
  let left = towers.length * ARCHERS_PER_TOWER[plan];
  for (const { tower, posts } of ranked) {
    // The tower the last of them reach is filled to its last post, too.
    shares.set(tower, left > 0 ? posts : 0);
    left -= posts;
  }
  return shares;
}

/** The danger of the `roads` past `at`, each weighed by how far ahead of the base it lies on that road. */
function roadDanger(terrain: TerrainGraph, roads: readonly EnemyRoad[], at: HalfCellNode): number {
  const node = terrain.nodeAtClamped(at.hx, at.hy);
  const nearest = roads[0]?.length ?? 0;
  let danger = 0;
  for (const road of roads) {
    const detour = detourOver(road, node);
    if (detour === null) continue;
    const ahead = Math.max(0, Math.floor((road.length - road.fromEnemy.lengthAt(node)) / NODE_UNITS));
    danger += dangerPct(road, detour, nearest) * ahead;
  }
  return danger;
}
