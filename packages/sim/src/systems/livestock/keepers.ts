import type { MixedHerd, Recipe } from '@open-northland/data';
import { ownerOf, playerPlacementTribes, Settler, seatUnlockedTribes } from '../../components/index.js';
import { contentIndex, jobAllowsAtomic } from '../../core/content-index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { craftablePool } from '../economy/production/craftable-pool.js';
import { typeAllowed } from '../progression/availability.js';
import { livestockGoodOfTribe, livestockTribeOfGood, nationKeepsSpecies } from '../readviews/index.js';

/**
 * Whether a person of `tribe` serving `owner` may claim and breed species `speciesGood`: its nation's good
 * permission (`allowgood`), as the map's permissions and script rule it. An unknown nation (a seat with no
 * declared one) keeps every species.
 */
export function tribeKeepsSpecies(
  world: World,
  ctx: SystemContext,
  owner: number | undefined,
  tribe: number | undefined,
  speciesGood: number,
): boolean {
  return tribe === undefined || typeAllowed(world, ctx, owner, tribe, 'good', speciesGood);
}

/** {@link tribeKeepsSpecies} for the species of livestock creature `animal`; a species no good stands for
 *  has no permission to withhold it. */
export function tribeKeepsAnimal(
  world: World,
  ctx: SystemContext,
  owner: number | undefined,
  tribe: number | undefined,
  animal: Entity,
): boolean {
  const species = world.tryGet(animal, Settler)?.tribe;
  const good = species === undefined ? null : livestockGoodOfTribe(ctx.content, species);
  return good === null || tribeKeepsSpecies(world, ctx, owner, tribe, good);
}

/** Whether a nation `animal`'s owner plays, declared or unlocked by its people, keeps the animal's species by
 *  the content. An unowned animal and a seat of no known nation keep every species. */
export function ownerKeepsAnimal(world: World, ctx: SystemContext, animal: Entity): boolean {
  const owner = ownerOf(world, animal);
  const species = world.tryGet(animal, Settler)?.tribe;
  if (owner === undefined || species === undefined) return true;
  const nations = [...(playerPlacementTribes(world, owner) ?? []), ...seatUnlockedTribes(world, owner)];
  return nations.length === 0 || nations.some((nation) => nationKeepsSpecies(ctx.content, nation, species));
}

/** Whether `breeder` (an employed settler) tends species `good` by trade and nation: his trade plays the
 *  species' produce atomic and his nation keeps it. His production choice is the caller's to read. */
function breederMayTend(
  world: World,
  ctx: SystemContext,
  breeder: Entity,
  owner: number | undefined,
  good: number,
): boolean {
  const settler = world.tryGet(breeder, Settler);
  if (settler === undefined || settler.jobType === null) return false;
  if (livestockTribeOfGood(ctx.content, good) === null) return false;
  const produce = contentIndex(ctx.content).goods.get(good)?.atomics.produce;
  if (produce == null || !jobAllowsAtomic(ctx.content, settler.jobType, produce)) return false;
  return tribeKeepsSpecies(world, ctx, owner, settler.tribe, good);
}

/** How `tribe` keeps several species on one farm (`mixedHerd`), or undefined for a nation whose one feeding
 *  breeds one species. */
export function mixedHerdOf(ctx: SystemContext, tribe: number): MixedHerd | undefined {
  return contentIndex(ctx.content).tribes.get(tribe)?.mixedHerd;
}

/** The species `breeder` tends at a farm with `recipes`, in his rotation order: his production choice narrowed
 *  to the species {@link breederMayTend} lets him tend. */
export function speciesTendedBy(
  world: World,
  ctx: SystemContext,
  breeder: Entity,
  owner: number | undefined,
  recipes: ReadonlyMap<number, Recipe>,
): number[] {
  return craftablePool(world, ctx, breeder, recipes).filter((good) =>
    breederMayTend(world, ctx, breeder, owner, good),
  );
}
