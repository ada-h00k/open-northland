import { Carrying, Settler, SiteAssignment, UnderConstruction } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { holdForts } from '../../ai-shared/hold-ground.js';
import { seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import type { SpareForce } from '../../ai-shared/workforce/pool.js';
import type { SystemContext } from '../../context.js';
import { atomicHoldsSettler } from '../../settlers/atomics/busy.js';
import { standsOnHoldGround } from '../military/operations/hold-fort.js';

/** The builders sent to a tower site on the ground the seat's army holds (authored): each load is a walk
 *  across the map, and a tower's whole bill is about ten. */
export const FORT_SITE_BUILDERS = 3;

/**
 * Keep {@link FORT_SITE_BUILDERS} builders pinned to the seat's unfinished tower on the ground its army
 * holds, by the order a player sends a builder to one site with: such a site lies past the signposts, so no
 * builder turns to it of his own accord. Claims them out of `force`, so no other rung posts them, and lets
 * them go once the army stands there no more.
 */
export function allocateFortBuilders(
  world: World,
  ctx: SystemContext,
  player: number,
  force: SpareForce,
  builderJob: number | null,
): PlayerCommand[] {
  if (builderJob === null || !seatPlaysForGround(world, player)) return [];
  const sites = holdForts(world, ctx, player).filter((e) => world.has(e, UnderConstruction));
  const site = sites[0];
  if (site === undefined) return [];
  const pinnedThere = (e: Entity): boolean => {
    const assigned = world.tryGet(e, SiteAssignment);
    return assigned?.pinned === true && sites.includes(assigned.site);
  };
  if (!standsOnHoldGround(world, player)) {
    return force
      .remaining()
      .filter(pinnedThere)
      .map((entity): PlayerCommand => ({ kind: 'unassignBuilder', entity }));
  }
  const commands: PlayerCommand[] = [];
  let crew = 0;
  while (force.take(pinnedThere) !== null) crew++;
  const free = (e: Entity): boolean =>
    world.get(e, Settler).jobType === builderJob &&
    world.tryGet(e, SiteAssignment)?.pinned !== true &&
    !world.has(e, Carrying) &&
    !atomicHoldsSettler(world, e);
  for (; crew < FORT_SITE_BUILDERS; crew++) {
    const entity = force.take(free);
    if (entity === null) break;
    commands.push({ kind: 'assignBuilder', entity, site });
  }
  return commands;
}
