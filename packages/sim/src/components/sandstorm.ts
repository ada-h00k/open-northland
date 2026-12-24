import { defineComponent } from '../ecs/world.js';

/** What a house's workers have stirred up toward its next sandstorm, in units of its type's full charge
 *  (`BuildingType.sandstorm`). Absent for a house that holds none. */
export const StormCharge = defineComponent<{ amount: number }>('StormCharge', 'economy');

/** A sandstorm over the map, an entity of its own: it slows every fighter within `radius` map points of
 *  its centre until `until`. Our rule, not the original's. */
export const Sandstorm = defineComponent<{
  /** The seat that called it. */
  player: number;
  /** The centre, a half-cell node. */
  hx: number;
  hy: number;
  radius: number;
  startedAt: number;
  until: number;
  walkPacePct: number;
  attackPacePct: number;
}>('Sandstorm', 'combat');

/** A fighter a sandstorm holds: the share of his pace it leaves him, walking and striking. */
export const SandBlown = defineComponent<{
  walkPacePct: number;
  attackPacePct: number;
}>('SandBlown', 'settlers');
