import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { believedBuildings } from '../../../computer-player/knowledge/intel/index.js';
import { standing, strengthOf, sumOf } from '../../../computer-player/military/tactics/strength.js';
import type { SystemContext } from '../../../context.js';
import { interactionCell } from '../../../settlers/targets/index.js';
import { anchorNodeOf } from '../../node-geometry.js';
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

/** Under what {@link standing}, in permille, of a seat's men the armies take all of them (authored): three times
 *  their strength. Owner ruling: the whole army answers an army, and falls back while it gathers. */
const WHOLE_ARMY_UNDER = 9000;

/** One body of enemy fighters. */
export type EnemyArmy = Body<Raider>;

/**
 * The bodies of `raiders` that come at `player`'s `owned` buildings by land as armies, the largest first: of
 * {@link ARMY_MIN_MEN} or more, within {@link ARMY_COMING_NODES} of a building and nearer to it than to any
 * enemy house the seat believes stands, since an army by its own houses is at home, not at the seat's door.
 */
export function armiesComing(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  raiders: readonly Raider[],
): readonly EnemyArmy[] {
  const home = owned[0];
  if (home === undefined || raiders.length < ARMY_MIN_MEN) return [];
  const land = terrain.componentOf(interactionCell(world, ctx, terrain, home));
  const spotsOf = (houses: readonly Entity[]) => houses.flatMap((e) => anchorNodeOf(world, e) ?? []);
  const ours = spotsOf(owned);
  const near = bodiesOf(raiders.filter((r) => r.component === land)).filter(
    ({ men, centre }) => men.length >= ARMY_MIN_MEN && nearestOf(ours, centre) <= ARMY_COMING_NODES,
  );
  if (near.length === 0) return near;
  const { seen, remembered } = believedBuildings(world, ctx, player);
  const theirs = [...spotsOf(seen), ...remembered];
  return near.filter(({ centre }) => nearestOf(ours, centre) < nearestOf(theirs, centre));
}

/** How far the nearest of `spots` lies from `at`, in map points; infinite with none. */
function nearestOf(spots: readonly HalfCellNode[], at: HalfCellNode): number {
  return spots.reduce((nearest, spot) => Math.min(nearest, hexDistance(spot, at)), Number.POSITIVE_INFINITY);
}

/** Whether the `armies` together are a match for the seat's `men` that takes them all, its tower crews counted as men
 *  like the others. */
export function takeWholeArmy(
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
  return standing(strengthOf(world, ctx, men), theirs, 0) < WHOLE_ARMY_UNDER;
}
