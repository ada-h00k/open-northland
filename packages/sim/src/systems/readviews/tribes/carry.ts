import type { ContentSet } from '@open-northland/data';
import { CARRY_CAPACITY, Settler } from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { personJobOf } from '../people/stage.js';

/** The most units of one good a settler of `tribe` holding `jobType` carries at once: its nation's
 *  `carryUnits` for the job, else {@link CARRY_CAPACITY}. */
export function handsUnits(content: ContentSet, tribe: number, jobType: number | null): number {
  if (jobType === null) return CARRY_CAPACITY;
  return contentIndex(content).tribes.get(tribe)?.nation?.carryUnits[jobType] ?? CARRY_CAPACITY;
}

/** The most units of one good such a settler carries for the material of a building or a vehicle going up:
 *  its nation's `buildCarryUnits` where that is more than its hands hold. */
export function buildMaterialUnits(content: ContentSet, tribe: number, jobType: number | null): number {
  const build = contentIndex(content).tribes.get(tribe)?.nation?.buildCarryUnits ?? CARRY_CAPACITY;
  return Math.max(build, handsUnits(content, tribe, jobType));
}

/** {@link handsUnits} of `settler`, by the job it holds. */
export function handsUnitsOf(world: World, content: ContentSet, settler: Entity): number {
  const tribe = world.tryGet(settler, Settler)?.tribe;
  return tribe === undefined
    ? CARRY_CAPACITY
    : handsUnits(content, tribe, personJobOf(world, content, settler));
}
