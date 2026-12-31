import type { ComputerDifficulty } from '@open-northland/lockstep';
import type { KeptSide } from '../../network/ranked/kept-side.js';

/** What the player set up for ranked training. */
export interface TrainingChoice {
  /** Whether Start begins a training match rather than an ordinary game. */
  readonly on: boolean;
  /** Null for the one the pool offers first. */
  readonly speed: number | null;
  /** The computer's nations and colour. The player's are those of their ranked games. */
  readonly opponent: KeptSide;
  readonly difficulty: ComputerDifficulty;
}

/** What a lobby offers first: an ordinary game, and in training an opponent of any nation and colour. */
export function initialTrainingChoice(): TrainingChoice {
  return {
    on: false,
    speed: null,
    opponent: { rankedNation: null, rankedNationDraw: true, rankedNations: [], rankedColor: null },
    difficulty: 'hard',
  };
}
