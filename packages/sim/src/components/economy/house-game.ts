import { defineComponent, type Entity } from '../../ecs/world.js';
import type { NodeId } from '../../nav/terrain/index.js';

/**
 * The game a hunters' house has coming: the ticks one hunter alone would have waited for it, in percent and
 * less what was tracked down already, and whether its hunters found no open ground to look for a trail on.
 * `systems/wildlife/house-game` owns the lifecycle.
 */
export const GameDraw = defineComponent<{ progress: number; shut: boolean }>('GameDraw', 'economy', {
  simOnly: true,
});

/** A wild animal a hunter of the hunters' house `house` tracked down; the mark goes with the animal, and
 *  outlives the house, whose game then roams on as any other. */
export const DrawnGame = defineComponent<{ house: Entity }>('DrawnGame', 'economy', { simOnly: true });

/** Where a hunter of a hunters' house goes next to look for a trail (`drives/economy/game-trail.ts`). */
export const GameTrail = defineComponent<{ spot: NodeId }>('GameTrail', 'economy', { simOnly: true });
