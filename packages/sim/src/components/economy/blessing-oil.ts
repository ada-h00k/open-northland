import { defineComponent } from '../../ecs/world.js';

/** The holy oil a priest carries from his temple to the soldiers he blesses. It left the temple's store as he
 *  took it; it is gone once it has healed its worth. */
export const BlessingOil = defineComponent<{
  /** Hitpoints it still heals. A share given on the last of it leaves this below zero. */
  hitpointsLeft: number;
}>('BlessingOil', 'economy');
