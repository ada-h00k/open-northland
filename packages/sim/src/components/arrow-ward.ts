import { defineComponent } from '../ecs/world.js';

/** A ward draught at work on a body: until tick `until` an arrow that reaches it glances off with
 *  `chancePct`, playing logic sound type `soundType`. */
export const ArrowWard = defineComponent<{
  until: number;
  chancePct: number;
  soundType: number;
}>('ArrowWard', 'settlers', {
  simOnlyFields: ['until', 'chancePct', 'soundType'],
});
