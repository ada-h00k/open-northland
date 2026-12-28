import { mapBriefOf } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import { anchorNodeOf } from '../../node-geometry.js';
import { attackedSpots } from '../approach/attacked-spots.js';
import { dangerPct, detourOver, type EnemyRoad, enemyRoads } from '../approach/enemy-roads.js';
import { NODE_UNITS } from '../approach/start-ground.js';

/** How near a tower a spot lies that its archers defend, in hex nodes (authored): a posted bow's reach less
 *  the body of the tower. */
export const COVERED_NODES = 24;

/**
 * Of `player`'s standing `towers` the ones an enemy is likely to meet, the likeliest first (owner ruling: the
 * places most obvious to be attacked matter most): by the attacks their ground saw lately
 * ({@link attackedSpots}), then by the danger of the enemies' roads past them ({@link enemyRoads}), farther out
 * first, then by id. All of them where nothing tells one from another, as on an island only ships reach.
 */
export function towersOnTheWay(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  towers: readonly Entity[],
): readonly Entity[] {
  if (towers.length === 0) return [];
  const attacked = attackedSpots(world, ctx, player, () => true);
  const start = mapBriefOf(world)?.seats.find((seat) => seat.player === player);
  const roads = start === undefined ? [] : enemyRoads(world, ctx, terrain, player, start);
  const ranked = towers.map((tower) => {
    const at = anchorNodeOf(world, tower);
    if (at === null) return { tower, attacks: 0, danger: 0 };
    let attacks = 0;
    for (const spot of attacked) if (hexDistance(spot.node, at) <= COVERED_NODES) attacks += spot.attacks;
    return { tower, attacks, danger: roadDanger(terrain, roads, at) };
  });
  const met = ranked.filter(({ attacks, danger }) => attacks > 0 || danger > 0);
  return (met.length > 0 ? met : ranked)
    .sort((a, b) => b.attacks - a.attacks || b.danger - a.danger || a.tower - b.tower)
    .map(({ tower }) => tower);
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
