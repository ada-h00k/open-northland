import { defineComponent } from '../../ecs/world.js';

/**
 * A finished temple's holy fire, recorded by the temple aura system the tick the temple is finished and
 * kept once a game second. It burns while the temple holds oil its priests may take and its owner has not
 * put it out; a map-scripted seat's burns while the temple stands unwounded, whatever it holds.
 */
export const TempleFire = defineComponent<{
  /** Whether the fire burns, so it shows. */
  burning: boolean;
  /** Whether its owner put the fire out (`setTempleFire`): its priests take no oil and bless no one. */
  doused: boolean;
  /** The good its priests bless with, null for a temple of a map-scripted seat or one that stores none. */
  fuelGood: number | null;
}>('TempleFire', 'economy');
