import { ANIMAL_FLAG, type ContentSet, HOUSE_BEHAVIOUR, MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  hasAnimalFlag,
  hasHouseBehaviour,
  hasMissionBehaviour,
  ownerOf,
  Settler,
  seatInvulnerable,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { isPlayableTribe } from '../readviews/index.js';

/** Whether nothing may wound this human: a map script's invulnerable bit, or the debug tools' shield
 *  over its seat's people. Its animals, monsters and vehicles stay harmable. */
export function isInvulnerableHuman(world: World, content: ContentSet, e: Entity): boolean {
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.INVULNERABLE)) return true;
  const owner = ownerOf(world, e);
  if (owner === undefined || !seatInvulnerable(world, owner)) return false;
  const settler = world.tryGet(e, Settler);
  return settler !== undefined && isPlayableTribe(content, settler.tribe);
}

/** Whether nothing may take hitpoints off `target`: an invulnerable human, a house's indestructible bit
 *  or an animal's no-damage flag. */
export function isUnharmable(world: World, content: ContentSet, target: Entity): boolean {
  return (
    isInvulnerableHuman(world, content, target) ||
    hasHouseBehaviour(world, target, HOUSE_BEHAVIOUR.INDESTRUCTIBLE) ||
    hasAnimalFlag(world, target, ANIMAL_FLAG.TAKES_NO_DAMAGE)
  );
}
