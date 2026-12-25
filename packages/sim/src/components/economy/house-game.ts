import { defineComponent, type Entity } from '../../ecs/world.js';
import type { NodeId } from '../../nav/terrain/index.js';

/**
 * The game a hunters' house has coming: the ticks one hunter alone would have waited for it, in percent and
 * less what was tracked down already. `systems/wildlife/house-game` owns the lifecycle.
 */
export const GameDraw = defineComponent<{ progress: number }>('GameDraw', 'economy', { simOnly: true });

/** A wild animal a hunter of the hunters' house `house` tracked down; the mark goes with the animal, and
 *  outlives the house, whose game then roams on as any other. */
export const DrawnGame = defineComponent<{ house: Entity }>('DrawnGame', 'economy', { simOnly: true });

/** Where a hunter of a hunters' house goes next to look for a trail, null while he finds no open ground to
 *  look on (`drives/economy/game-trail.ts`). */
export const GameTrail = defineComponent<{ spot: NodeId | null }>('GameTrail', 'economy', { simOnly: true });

/**
 * The ground the hunters of a hunters' house look for trails on, as its last survey found it
 * (`systems/wildlife/trail-survey.ts`): the `spots` a short walk leads to from its door, how far (map points)
 * from the house they hunt, how far the spots keep from buildings, how much of the ground near the house is
 * clear of buildings in percent, and the tick of the next survey.
 */
export const TrailGround = defineComponent<{
  spots: NodeId[];
  reach: number;
  clearance: number;
  clearPct: number;
  surveyAt: number;
}>('TrailGround', 'economy', { simOnlyFields: ['spots', 'clearance', 'clearPct', 'surveyAt'] });
