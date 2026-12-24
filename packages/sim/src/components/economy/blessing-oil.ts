import { defineComponent } from '../../ecs/world.js';

/** The holy oil a priest carries from his temple to the soldiers he blesses. The unit left the temple's
 *  store as he took it; it is gone once it has healed its worth. */
export const BlessingOil = defineComponent<{
  /** Hitpoints the unit still heals. */
  hitpointsLeft: number;
}>('BlessingOil', 'economy');
