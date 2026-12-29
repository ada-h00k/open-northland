import type { StormGrip } from '@open-northland/data';
import { defineComponent } from '../ecs/world.js';

/** What a house's workers have stirred up toward its next sandstorm, in units of its type's full charge
 *  (`BuildingType.sandstorm`). Absent for a house that holds none. */
export const StormCharge = defineComponent<{ amount: number }>('StormCharge', 'economy');

/** A sandstorm over the map, an entity of its own: it slows every fighter within `radius` map points of
 *  its centre until `until`, in full within `coreRadius` and ever less past it. From `startedAt` to
 *  `fullAt` it only gathers strength where it was called, then its centre wanders in straight legs
 *  (`stormCentreAt`). Our rule, not the original's. */
export const Sandstorm = defineComponent<{
  /** The seat that called it. */
  player: number;
  /** The nation of the house that called it, whose fighters it slows by `kin`. */
  tribe: number | undefined;
  /** The half-cell node it was called on, which its centre stays within `wanderRadius` map points of. */
  hx: number;
  hy: number;
  /** The leg its centre is on: the nodes it leads between and the ticks it leaves and arrives at. */
  fromHx: number;
  fromHy: number;
  toHx: number;
  toHy: number;
  legFrom: number;
  legUntil: number;
  wanderRadius: number;
  /** Map points its centre wanders in a game minute. */
  wanderPace: number;
  radius: number;
  coreRadius: number;
  startedAt: number;
  fullAt: number;
  until: number;
  walkPacePct: number;
  attackPacePct: number;
  /** The share of the shots it blows off their mark. */
  shotLossPct: number;
  kin: StormGrip;
}>('Sandstorm', 'combat');

/** A fighter a sandstorm holds: the share of his pace it leaves him where he stands, walking and striking,
 *  and the share of the shots from there it blows off their mark. */
export const SandBlown = defineComponent<{
  walkPacePct: number;
  attackPacePct: number;
  shotLossPct: number;
}>('SandBlown', 'settlers');
