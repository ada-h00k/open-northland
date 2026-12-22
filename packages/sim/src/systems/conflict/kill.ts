import {
  AnimalForm,
  FatalBlow,
  isWildlife,
  Person,
  recordHumanKill,
  UNOWNED_KEY,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';
import { spawnCarcasses } from '../settlers/atomics/effects/combat/hit/carcass.js';

/**
 * Credit `killer`, of side `side`, with `target`, whose pool his blow or his poison just emptied. A hunter's
 * prey leaves its cadaver, anything but wildlife names the side for the counts kept as the cleanup reaps it,
 * and only a human, in an animal's body too, enters the kill tally a mission goal reads. A dead killer is
 * tolerated.
 */
export function creditKill(
  world: World,
  ctx: SystemContext,
  killer: Entity | null,
  side: number | undefined,
  target: Entity,
): void {
  if (killer !== null) spawnCarcasses(world, ctx, killer, target);
  const animalForm = world.has(target, AnimalForm);
  if (!isWildlife(world, target) || animalForm)
    world.add(target, FatalBlow, { player: side ?? UNOWNED_KEY });
  if (world.has(target, Person) || animalForm) recordHumanKill(world, side);
}
