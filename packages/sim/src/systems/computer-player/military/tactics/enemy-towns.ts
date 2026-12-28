import { Building, fightsPlayer, MAX_PLAYERS } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { houseNationOf } from '../../../readviews/index.js';
import { believedBuildings } from '../../knowledge/intel/index.js';
import { believedTownDefence, type TownDefence } from '../assault-cost.js';
import type { CoverFire } from './cover-fire.js';

/** The enemies' towns as a seat believes them. */
export interface EnemyTowns extends CoverFire {
  /** How far the nearest of their buildings is, in map points; infinite with none known. */
  distance(at: HalfCellNode): number;
}

/** The {@link EnemyTowns} of `player`'s enemies, a house out of sight counted as one of its own nation (the first of
 *  `owned`). Read when first asked for: each enemy's believed buildings and the people it sees of him. */
export function enemyTownsOf(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): EnemyTowns {
  let towns: TownDefence[] | null = null;
  const read = (): TownDefence[] => {
    const [house] = owned;
    const nation = house === undefined ? undefined : houseNationOf(ctx.content, world.get(house, Building));
    const found: TownDefence[] = [];
    for (let owner = 0; owner < MAX_PLAYERS; owner++) {
      if (owner !== player && fightsPlayer(world, player, owner))
        found.push(believedTownDefence(world, ctx, player, owner, nation, false));
    }
    return found;
  };
  let places: HalfCellNode[] | null = null;
  const standing = (): HalfCellNode[] => {
    const { seen, remembered } = believedBuildings(world, ctx, player);
    return [...seen.flatMap((e) => anchorNodeOf(world, e) ?? []), ...remembered];
  };
  return {
    distance(at) {
      places ??= standing();
      let nearest = Number.POSITIVE_INFINITY;
      for (const place of places) nearest = Math.min(nearest, hexDistance(place, at));
      return nearest;
    },
    at(at) {
      towns ??= read();
      let fire = 0;
      for (const { strongholds } of towns) {
        for (const house of strongholds) if (hexDistance(house.at, at) <= house.reach) fire += house.fire;
      }
      return fire;
    },
  };
}
