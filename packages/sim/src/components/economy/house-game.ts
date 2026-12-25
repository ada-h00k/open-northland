import { defineComponent, type Entity } from '../../ecs/world.js';

/**
 * A hunters' house on its way to the next animal its ground draws: the ticks one hunter alone would have
 * waited, in percent, and whether the last one due found no open ground to come out on.
 * `systems/wildlife/house-game` owns the lifecycle.
 */
export const GameDraw = defineComponent<{ progress: number; shut: boolean }>('GameDraw', 'economy', {
  simOnly: true,
});

/** A wild animal that came to the ground of the hunters' house `house`; the mark goes with the animal, and
 *  outlives the house, whose game then roams on as any other. */
export const DrawnGame = defineComponent<{ house: Entity }>('DrawnGame', 'economy', { simOnly: true });
