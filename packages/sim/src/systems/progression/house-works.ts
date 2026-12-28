import type { HouseWorks } from '@open-northland/data';
import { learningSlowdownFactor, Settler, SettlerProgress } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { ownedSettlers } from '../ai-shared/seat-roster.js';
import type { ContentContext } from '../context.js';
import { personJobOf } from '../readviews/people/stage.js';
import { neededRepeats, requirementRepeats } from './repeats.js';

/** How far a seat is with the works a house waits for: the most one person has done, and how many it takes. */
export interface HouseWorksProgress {
  readonly current: number;
  readonly required: number;
}

/** Whether one person's `experience` holds the works `requirement` asks for, summed over its tracks. */
export function worksDone(
  ctx: ContentContext,
  experience: ReadonlyMap<number, number>,
  requirement: Pick<HouseWorks, 'amount' | 'experienceTypes'>,
  slowdown: number,
): boolean {
  const repeats = requirementRepeats(ctx.content.jobExperience, experience, requirement.experienceTypes);
  return repeats >= neededRepeats(requirement, slowdown);
}

/** `owner`'s people of `tribe` with their experience, in ascending id. One without a job is left out, as
 *  the discovery pass never reads him. */
function* practisedPeople(
  world: World,
  ctx: ContentContext,
  owner: number,
  tribe: number,
): Generator<{ readonly entity: Entity; readonly experience: ReadonlyMap<number, number> }> {
  for (const entity of ownedSettlers(world, owner)) {
    if (world.tryGet(entity, Settler)?.tribe !== tribe) continue;
    if (personJobOf(world, ctx.content, entity) === null) continue;
    const experience = world.tryGet(entity, SettlerProgress)?.experience;
    if (experience !== undefined) yield { entity, experience };
  }
}

/** How far `owner`'s people of `tribe` are with `works`, whatever trade each holds now. */
export function seatWorksProgress(
  world: World,
  ctx: ContentContext,
  owner: number | undefined,
  tribe: number,
  works: HouseWorks,
): HouseWorksProgress {
  let current = 0;
  if (owner !== undefined) {
    for (const { experience } of practisedPeople(world, ctx, owner, tribe)) {
      const repeats = requirementRepeats(ctx.content.jobExperience, experience, works.experienceTypes);
      current = Math.max(current, repeats);
    }
  }
  return { current, required: neededRepeats(works, learningSlowdownFactor(world)) };
}

/** The first of `owner`'s people of `tribe`, by id, who has done the first of `works`; undefined while one of
 *  `works` is done by nobody. */
export function worksHolder(
  world: World,
  ctx: ContentContext,
  owner: number,
  tribe: number,
  works: readonly HouseWorks[],
): Entity | undefined {
  const slowdown = learningSlowdownFactor(world);
  let first: Entity | undefined;
  for (const row of works) {
    let holder: Entity | undefined;
    for (const { entity, experience } of practisedPeople(world, ctx, owner, tribe)) {
      if (!worksDone(ctx, experience, row, slowdown)) continue;
      holder = entity;
      break;
    }
    if (holder === undefined) return undefined;
    first ??= holder;
  }
  return first;
}
