import { defineComponent, type Entity, type World } from '../ecs/world.js';

/**
 * An agility draught at work on a body: until tick `until` an arrow about to strike it goes into the
 * ground beside it with `dodgeChancePct`, and until `hasteUntil` it walks at `walkPacePct` percent of its pace.
 */
export const Agility = defineComponent<{
  until: number;
  dodgeChancePct: number;
  /** The tick the haste ends at; `undefined` once it has. */
  hasteUntil: number | undefined;
  walkPacePct: number;
}>('Agility', 'settlers');

/** The percent `e`'s agility walks at while its haste lasts, undefined outside one. */
export function hastePacePct(world: World, e: Entity): number | undefined {
  const agility = world.tryGet(e, Agility);
  return agility?.hasteUntil === undefined ? undefined : agility.walkPacePct;
}
