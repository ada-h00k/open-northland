import { Building, fightsPlayer, isPlayerDead, MAX_PLAYERS } from '../../../../components/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { hexDistance } from '../../../../nav/halfcell.js';
import type { SystemContext } from '../../../context.js';
import { houseNationOf } from '../../../readviews/index.js';
import { believedBuildings } from '../../knowledge/intel/index.js';
import { believedTownDefence, type TownDefence } from '../assault-cost.js';
import { armyOfAge } from '../enemy-strength.js';
import type { CoverFire } from './cover-fire.js';

/** The {@link CoverFire} of the towns `player` believes its enemies hold, a house out of sight counted as one of its
 *  own nation (the first of `owned`). Read when first asked for: each enemy's believed buildings and the people it
 *  sees of him. */
export function enemyTownsOf(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): CoverFire {
  let towns: TownDefence[] | null = null;
  const read = (): TownDefence[] => {
    const [house] = owned;
    const nation = house === undefined ? undefined : houseNationOf(ctx.content, world.get(house, Building));
    const usual = armyOfAge(world, ctx, player);
    const found: TownDefence[] = [];
    for (let owner = 0; owner < MAX_PLAYERS; owner++) {
      if (owner === player || isPlayerDead(world, owner) || !fightsPlayer(world, player, owner)) continue;
      const { seen, remembered } = believedBuildings(world, ctx, player, owner);
      if (seen.length + remembered.length > 0)
        found.push(believedTownDefence(world, ctx, player, owner, nation, false, usual));
    }
    return found;
  };
  return {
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
