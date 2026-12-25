import { ownerOf, playerPlacementTribes, Settler } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { buildingTypeByContentId, goodTypeByContentId } from '../ai-shared/content-lookup.js';
import type { SystemContext } from '../context.js';
import { freeStockOf, herdedFarms, herdOf, speciesGoodOf, tribeKeepsSpecies } from '../livestock/index.js';
import { typeAllowed } from '../progression/availability.js';
import { livestockGoodOfTribe } from '../readviews/index.js';
import { seatHasSide } from './seat-side.js';

/** Owner ruling: a seat keeps a species once it owns this many of it, a breeding pair. Under it the animal
 *  farm cannot breed the species and the clothing made from it stops. */
export const HERD_PAIR = 2;

/** The species goods whose slaughter gives leather, by content id; a nation breeds the ones it may keep. */
export const LEATHER_SPECIES = ['cattle', 'goats', 'camels'] as const;

/** The hunters' house, by content id. */
export const HUNTER_HUT = 'work_hunter_hut';

/** Whether `player`'s seat lives off hunters' houses, which its nation may raise. Owner ruling: such a seat
 *  keeps no {@link LEATHER_SPECIES} at all, its huts giving the meat and the leather, and keeps sheep, for
 *  the wool of its army's tunics, only while it has no iron to dress the army in. */
export function seatLivesOffHuts(world: World, ctx: SystemContext, player: number): boolean {
  const nation = seatNation(world, player);
  const hut = buildingTypeByContentId(ctx.content, HUNTER_HUT);
  return (
    nation !== undefined &&
    hut?.game !== undefined &&
    typeAllowed(world, ctx, player, nation, 'house', hut.typeId)
  );
}

/**
 * Which species the seat keeps at least a {@link HERD_PAIR} of (owner ruling): both, only cattle (the
 * leather for shoes and leather armour), only sheep (the wool for tunics), or none, when the animal farm
 * stops, and the tailors with it but where hunters' houses feed them ({@link seatClothSource}). A nation's other {@link LEATHER_SPECIES} count with the cattle.
 */
export type HerdKept = 'both' | 'cattle' | 'sheep' | 'none';

/**
 * The species `player` keeps ({@link HerdKept}), counting every animal it owns: the claimed stock no farm
 * holds and the herds of its farms, young ones included. A content without the sheep or the cattle good
 * reads `both`, since no breeder there raises the missing one.
 *
 * Cost: the seat's own animals and the farms holding a herd, both read off the livestock indexes.
 */
export function seatHerdKept(world: World, ctx: SystemContext, player: number): HerdKept {
  const sheepGood = goodTypeByContentId(ctx.content, 'sheep')?.typeId;
  const cattleGood = goodTypeByContentId(ctx.content, 'cattle')?.typeId;
  if (sheepGood === undefined || cattleGood === undefined) return 'both';
  let sheep = 0;
  const huts = seatLivesOffHuts(world, ctx, player);
  const leather = new Map<number, number>(huts ? [] : [[cattleGood, 0]]);
  const wool = !huts || seatKeepsSpecies(world, ctx, player, sheepGood);
  for (const id of LEATHER_SPECIES) {
    const good = goodTypeByContentId(ctx.content, id)?.typeId;
    if (good !== undefined && seatKeepsSpecies(world, ctx, player, good)) leather.set(good, 0);
  }
  const count = (good: number | null): void => {
    if (good === sheepGood) sheep += 1;
    else if (good !== null && leather.has(good)) leather.set(good, (leather.get(good) ?? 0) + 1);
  };
  const freeStock = freeStockOf(world, player);
  for (let i = 0; i < freeStock.length; i++) {
    const animal = freeStock[i];
    if (animal === undefined) continue;
    count(speciesGoodOf(world, ctx, animal));
  }
  const farms = herdedFarms(world);
  for (let i = 0; i < farms.length; i++) {
    const farm = farms[i];
    if (farm === undefined) continue;
    if (ownerOf(world, farm) !== player) continue;
    const herd = herdOf(world, farm);
    for (let j = 0; j < herd.length; j++) {
      const animal = herd[j];
      if (animal === undefined) continue;
      count(speciesGoodOf(world, ctx, animal));
    }
  }
  const keepsSheep = wool && sheep >= HERD_PAIR;
  const keepsCattle = [...leather.values()].some((count) => count >= HERD_PAIR);
  if (keepsSheep && keepsCattle) return 'both';
  if (keepsCattle) return 'cattle';
  return keepsSheep ? 'sheep' : 'none';
}

/** What the seat's tailors sew from, as {@link seatHerdKept} names it: its herd, the leather of its hunters'
 *  houses standing in for the cattle. */
export function seatClothSource(world: World, ctx: SystemContext, player: number): HerdKept {
  const herd = seatHerdKept(world, ctx, player);
  if (!seatLivesOffHuts(world, ctx, player)) return herd;
  return herd === 'sheep' ? 'both' : 'cattle';
}

/** The nation a computer seat's people come from: the first it places, or undefined for a seat with none
 *  declared, which keeps every species. */
export function seatNation(world: World, player: number): number | undefined {
  return playerPlacementTribes(world, player)?.[0];
}

/** Whether `player`'s seat may claim and breed livestock creature `animal`'s species, by its nation. */
export function seatKeepsAnimal(world: World, ctx: SystemContext, player: number, animal: Entity): boolean {
  const species = world.tryGet(animal, Settler)?.tribe;
  return species === undefined || seatKeepsSpeciesTribe(world, ctx, player, species);
}

/** Whether `player`'s seat may claim and breed the livestock species of animal tribe `species`, as
 *  {@link seatKeepsAnimal} reads it. */
export function seatKeepsSpeciesTribe(
  world: World,
  ctx: SystemContext,
  player: number,
  species: number,
): boolean {
  const good = livestockGoodOfTribe(ctx.content, species);
  return good === null || seatKeepsSpecies(world, ctx, player, good);
}

/** Whether `player`'s seat may keep the livestock species of good `speciesGood`: by its nation, and by the
 *  way it lives ({@link seatLivesOffHuts}). */
function seatKeepsSpecies(world: World, ctx: SystemContext, player: number, speciesGood: number): boolean {
  if (!tribeKeepsSpecies(world, ctx, player, seatNation(world, player), speciesGood)) return false;
  if (!seatLivesOffHuts(world, ctx, player)) return true;
  if (LEATHER_SPECIES.some((id) => goodTypeByContentId(ctx.content, id)?.typeId === speciesGood))
    return false;
  return !seatHasSide(world, player, 'ironArms');
}
