import { JOB_CARRIER } from '@open-northland/content/catalog/jobs';
import type { ContentSet } from '@open-northland/data';
import type { RiteCrafts } from '@open-northland/render';

/** Each building type that crafts by a recipe with the jobs that craft there: its posts without its porters. */
export function riteCrafts(buildings: ContentSet['buildings']): RiteCrafts {
  return new Map(
    buildings
      .filter((type) => type.recipes.length > 0 || (type.nationRecipes?.length ?? 0) > 0)
      .map((type) => [
        type.typeId,
        new Set(type.workers.map((post) => post.jobType).filter((job) => job !== JOB_CARRIER)),
      ]),
  );
}
