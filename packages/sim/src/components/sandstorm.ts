import { defineComponent } from '../ecs/world.js';

/** What a house's workers have stirred up toward its next sandstorm, in units of its type's full charge
 *  (`BuildingType.sandstorm`). Absent for a house that holds none. */
export const StormCharge = defineComponent<{ amount: number }>('StormCharge', 'economy');

/** A sandstorm over the map, an entity of its own: it slows every fighter within `radius` map points of
 *  its centre until `until`, in full within `coreRadius` and ever less past it. From `startedAt` to
 *  `fullAt` it only gathers strength. Our rule, not the original's. */
export const Sandstorm = defineComponent<{
  /** The seat that called it. */
  player: number;
  /** The centre, a half-cell node. */
  hx: number;
  hy: number;
  radius: number;
  coreRadius: number;
  startedAt: number;
  fullAt: number;
  until: number;
  walkPacePct: number;
  attackPacePct: number;
  /** The share of the shots it blows off their mark. */
  shotLossPct: number;
}>('Sandstorm', 'combat');

/** A fighter a sandstorm holds: the share of his pace it leaves him where he stands, walking and striking,
 *  and the share of the shots from there it blows off their mark. */
export const SandBlown = defineComponent<{
  walkPacePct: number;
  attackPacePct: number;
  shotLossPct: number;
}>('SandBlown', 'settlers');
