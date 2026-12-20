import type { ContentSet, SoldierTraits } from '@open-northland/data';
import { Settler } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { isSoldier } from '../people/roles.js';

/** The traits `e`'s nation gives its soldiers, or undefined for anyone who is no soldier or whose nation
 *  gives none. */
export function soldierTraitsOf(world: World, content: ContentSet, e: Entity): SoldierTraits | undefined {
  const tribe = world.tryGet(e, Settler)?.tribe;
  const traits = tribe === undefined ? undefined : contentIndex(content).tribes.get(tribe)?.soldier;
  return traits !== undefined && isSoldier(world, content, e) ? traits : undefined;
}
