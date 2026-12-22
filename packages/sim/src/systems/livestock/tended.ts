import { ownerOf, Production } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { livestockTribeOfGood } from '../readviews/index.js';
import { assignedWorkers } from '../stores/assigned-workers.js';
import { recipesByProductOf } from '../stores/index.js';
import { speciesTendedBy } from './keepers.js';

/**
 * The species goods some settler employed at `farm` tends ({@link speciesTendedBy}). A species with a
 * breeding cycle still running counts too, since a finite order spends its last unit when that cycle starts
 * and the calf needs its parents attached to be born. A farm holds animals only of these (named addition).
 */
export function tendedSpeciesOf(world: World, ctx: SystemContext, farm: Entity): ReadonlySet<number> {
  const tended = new Set<number>();
  const recipes = recipesByProductOf(world, ctx, farm);
  if (recipes === undefined) return tended;
  const cycles = world.tryGet(farm, Production)?.cycles ?? [];
  for (let k = 0; k < cycles.length; k++) {
    const cycle = cycles[k];
    if (cycle === undefined) continue;
    if (livestockTribeOfGood(ctx.content, cycle.goodType) !== null) tended.add(cycle.goodType);
  }
  const owner = ownerOf(world, farm);
  const workers = assignedWorkers(world, farm);
  for (let i = 0; i < workers.length; i++) {
    const worker = workers[i] as Entity;
    for (const good of speciesTendedBy(world, ctx, worker, owner, recipes)) tended.add(good);
  }
  return tended;
}
