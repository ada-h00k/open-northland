import { defineComponent } from '../ecs/world.js';

/** The Divine Care a temple called down on a soldier: the first blow that would kill him before tick
 *  `until` leaves him `leftPct` percent of his max hitpoints, and ends it. Our own rule. */
export const DivineCare = defineComponent<{ until: number; leftPct: number }>('DivineCare', 'settlers');
