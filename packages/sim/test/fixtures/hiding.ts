import { Hiding, playerBit } from '../../src/components/index.js';
import type { Entity, World } from '../../src/ecs/world.js';

/** Hide `e` from every side but its `owner`'s, as a good that hides its bearer does once he has kept still. */
export function hide(world: World, e: Entity, owner: number): void {
  world.add(e, Hiding, {
    stillSince: 0,
    seenBy: playerBit(owner),
    ambushUntil: undefined,
    rushPacePct: undefined,
  });
}
