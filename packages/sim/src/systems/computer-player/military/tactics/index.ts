import type { Entity, World } from '../../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import type { EnemyArmy } from '../../../ai-shared/military/defence/index.js';
import type { SystemContext } from '../../../context.js';
import { homeGroundOf } from '../strays.js';
import type { StandGround } from '../temple-station.js';
import { coverFireOf } from './cover-fire.js';
import { enemyTownsOf } from './enemy-towns.js';
import { type HomeBattle, homeBand, homeBattle } from './home-battle.js';
import { standsOf } from './stands.js';

export type { HomeBattle } from './home-battle.js';

/**
 * How the men of `player`'s seat at home meet the `armies` that come at its town and outmatch it, null with none.
 * `home` is where its men come home to; the archers called `toTowers` this decision are not its to order. All of it
 * follows from where the men stand now, so nothing is remembered between decisions: what the men are about already is
 * what holds a decision (`home-battle.ts`).
 */
export function fallBack(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  armies: readonly EnemyArmy[],
  home: NodeId | null,
  ground: StandGround,
  toTowers: ReadonlySet<Entity>,
): HomeBattle | null {
  if (home === null || armies.length === 0) return null;
  return homeBattle(
    world,
    ctx,
    terrain,
    standsOf(world, ctx, terrain, player, owned, home, ground),
    armies,
    coverFireOf(world, ctx, player, owned),
    enemyTownsOf(world, ctx, player, owned),
    homeGroundOf(world, ctx, terrain, owned),
    homeBand(world, ctx, terrain, player, home, toTowers),
  );
}
