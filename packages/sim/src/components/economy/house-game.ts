import { defineComponent, type Entity } from '../../ecs/world.js';
import type { NodeId } from '../../nav/terrain/index.js';

/** What a {@link GameBar} holds when it is full and leads its hunter to an animal. */
export const FULL_GAME_BAR = 10_000;

/** How far the signs a hunter of a hunters' house set have brought him toward his next animal, of
 *  {@link FULL_GAME_BAR}, and the place in his house's list of them of the kind he set last. Until his next
 *  sign `wider` is his ground stretched to the animal they led him to, while its centre stays his ground's.
 *  `systems/wildlife/house-game` owns the lifecycle. */
export const GameBar = defineComponent<{
  filled: number;
  lastSign: number;
  wider: { anchorCell: NodeId; radius: number } | null;
}>('GameBar', 'economy', { simOnlyFields: ['lastSign', 'wider'] });

/** A snare or a track of a hunter of a hunters' house, lying on the ground drawn as the `[GfxLandscape]`
 *  record `gfxIndex`. It goes with the animal it led him to, or at tick `until`. */
export const GameSign = defineComponent<{ gfxIndex: number; hunter: Entity; until: number }>(
  'GameSign',
  'economy',
  { simOnlyFields: ['hunter', 'until'] },
);

/** A wild animal `hunter` of a hunters' house tracked down, which the others of his player leave to him. The mark
 *  goes with the animal, and outlives his post, the animal then roaming on as any other. */
export const DrawnGame = defineComponent<{ hunter: Entity }>('DrawnGame', 'economy', { simOnly: true });

/** Where a hunter of a hunters' house goes next to set a sign (`drives/economy/game-trail.ts`). */
export interface GameTrailState {
  /** Null while he finds no open ground for one. */
  spot: NodeId | null;
  /** Its place in his house's list of signs. */
  sign: number;
  /** How many times he has bent over it already. */
  bends: number;
  /** Whether he goes through its headings from the last one back to the first. */
  back: boolean;
}

export const GameTrail = defineComponent<GameTrailState>('GameTrail', 'economy', { simOnly: true });

/**
 * The ground the hunters of a hunters' house set their signs on, as its last survey found it
 * (`systems/wildlife/trail-survey.ts`): the `spots` a short walk leads to from its door, how far (map points)
 * from the house they hunt, and the tick of the next survey.
 */
export const TrailGround = defineComponent<{
  spots: NodeId[];
  reach: number;
  surveyAt: number;
}>('TrailGround', 'economy', { simOnlyFields: ['spots', 'surveyAt'] });
