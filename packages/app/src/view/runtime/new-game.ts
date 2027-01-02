import type { SaveGame } from '@open-northland/sim';
import { FRESH_WORLD_MAX_TICK } from '@open-northland/world/game/world/map-world';
import type { StagedSession } from './save-load/index.js';

/** Whether a local map's world, standing at `tick`, is a new game: nothing was staged for it, or the fresh
 *  world of a sub-mission was, which comes as a save of its first ticks that holds its parent and resumes. */
export function startsNewGame(
  staged: Pick<StagedSession, 'resume' | 'replay'> & { readonly save: Pick<SaveGame, 'parent'> | null },
  tick: number,
): boolean {
  if (staged.replay !== null) return false;
  if (staged.save === null) return true;
  return staged.save.parent !== undefined && staged.resume && tick <= FRESH_WORLD_MAX_TICK;
}

/** When a game takes the assistant settings its player had remembered. */
export interface AssistantRecall {
  /** Whether the assistant's settings are the player's to remember: not before the game took the remembered
   *  ones, and never in a scene. */
  ready(): boolean;
  /** Once a frame, at the shown `tick`. */
  frame(tick: number): void;
}

/**
 * Runs `recall` once, in the first frame whose orders the session takes: a room's once its clock left
 * `startTick`, a duel's once it neither counts down nor stands, and at once in a game of this machine alone,
 * so one paused at its start already shows them. `newGame` is undefined for a scene.
 */
export function createAssistantRecall(deps: {
  readonly newGame: boolean | undefined;
  readonly startTick: number;
  readonly sharedClock: boolean;
  /** A duel's word that it takes no orders for now. */
  readonly ordersWait: (() => boolean) | undefined;
  readonly recall: () => void;
}): AssistantRecall {
  let owed = deps.newGame === true;
  return {
    ready: () => deps.newGame !== undefined && !owed,
    frame(tick) {
      if (!owed || (deps.sharedClock && tick <= deps.startTick) || deps.ordersWait?.() === true) return;
      owed = false;
      deps.recall();
    },
  };
}
