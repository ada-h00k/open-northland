import { defineComponent, type Entity } from '../../ecs/world.js';
import type { NodeId } from '../../nav/terrain/index.js';

/**
 * The game a hunter of a hunters' house has coming: the ticks he would have waited for it alone, in percent and
 * less what he tracked down already. `systems/wildlife/house-game` owns the lifecycle.
 */
export const GameDraw = defineComponent<{ progress: number }>('GameDraw', 'economy', { simOnly: true });

/** A wild animal `hunter` of a hunters' house tracked down, which the others of his player leave to him. The mark
 *  goes with the animal, and outlives his post, the animal then roaming on as any other. */
export const DrawnGame = defineComponent<{ hunter: Entity }>('DrawnGame', 'economy', { simOnly: true });

/** Where a hunter of a hunters' house goes next to look for a trail, null while he finds no open ground to
 *  look on (`drives/economy/game-trail.ts`). */
export const GameTrail = defineComponent<{ spot: NodeId | null }>('GameTrail', 'economy', { simOnly: true });

/**
 * The ground the hunters of a hunters' house look for trails on, as its last survey found it
 * (`systems/wildlife/trail-survey.ts`): the `spots` a short walk leads to from its door, how far (map points)
 * from the house they hunt, how much of the ground near the house is clear of buildings in percent, and the
 * tick of the next survey.
 */
export const TrailGround = defineComponent<{
  spots: NodeId[];
  reach: number;
  clearPct: number;
  surveyAt: number;
}>('TrailGround', 'economy', { simOnlyFields: ['spots', 'clearPct', 'surveyAt'] });
