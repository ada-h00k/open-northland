import { hexDistanceBetween } from '@open-northland/data';
import type { Entity, World } from '../../../../ecs/world.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { standing, strengthOf, sumOf } from '../../../computer-player/military/tactics/strength.js';
import type { SystemContext } from '../../../context.js';
import { interactionCell } from '../../../settlers/targets/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { type Body, bodiesOf } from '../bodies.js';
import { LIGHT_RAID_MEN } from './alarm.js';
import type { Raider } from './threat.js';

// An enemy army on its way to a settlement, told from a raid: a body of fighters standing together, as the
// seat sees it now. Where it is headed is not readable, so a body nearer than ARMY_COMING_NODES counts as coming.

/** The fewest fighters of one body that make an army: more than a light raid. */
const ARMY_MIN_MEN = LIGHT_RAID_MEN + 1;

/** How near a building of the seat's a body stands to count as coming at it, in map points (authored): twice
 *  the band a house watches, about half a minute's walk past it. */
const ARMY_COMING_NODES = 60;

/** Under what {@link standing}, in permille, of a seat's men the armies outmatch them (authored, played against
 *  600): a fight in the open that costs the seat every man leaves nearly half of theirs. */
const OUTMATCHED_UNDER = 800;

/** One body of enemy fighters. */
export type EnemyArmy = Body<Raider>;

/**
 * The bodies of `raiders` that come at the seat's `owned` buildings by land as armies, the largest first: of
 * {@link ARMY_MIN_MEN} or more, within {@link ARMY_COMING_NODES} of a building.
 */
export function armiesComing(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  owned: readonly Entity[],
  raiders: readonly Raider[],
): readonly EnemyArmy[] {
  const home = owned[0];
  if (home === undefined || raiders.length < ARMY_MIN_MEN) return [];
  const land = terrain.componentOf(interactionCell(world, ctx, terrain, home));
  return bodiesOf(raiders.filter((r) => r.component === land)).filter(
    ({ men, centre }) =>
      men.length >= ARMY_MIN_MEN &&
      owned.some((e) => {
        const at = entityNode(world, terrain, e);
        return (
          hexDistanceBetween(terrain.xOf(at), terrain.yOf(at), centre.hx, centre.hy) <= ARMY_COMING_NODES
        );
      }),
  );
}

/** Whether the `armies` together outmatch the seat's `men` in the open, its tower crews counted as men like the
 *  others. */
export function outmatches(
  world: World,
  ctx: SystemContext,
  armies: readonly EnemyArmy[],
  men: readonly Entity[],
): boolean {
  const theirs = sumOf(
    armies.map((army) =>
      strengthOf(
        world,
        ctx,
        army.men.map((m) => m.entity),
      ),
    ),
  );
  return standing(strengthOf(world, ctx, men), theirs, 0) < OUTMATCHED_UNDER;
}
