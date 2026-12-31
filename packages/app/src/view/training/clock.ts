import type { SessionDriver } from '@open-northland/lockstep';
import { RANKED_COUNTDOWN_MS } from '@open-northland/net-protocol';
import { secondsUntil } from '../../hud/ranked/hold.js';

/** What holds a training match up. */
export type TrainingHold =
  | { readonly kind: 'countdown'; readonly cause: 'start' | 'resume'; readonly seconds: number }
  | { readonly kind: 'paused' };

type State =
  /** A fresh match, before its world shows. */
  | { readonly kind: 'waiting' }
  | { readonly kind: 'countdown'; readonly cause: 'start' | 'resume'; readonly endsAt: number }
  | { readonly kind: 'paused' }
  | { readonly kind: 'running' };

/** The clock of a training match, which a relay keeps in a ranked one: it runs or stands paused, and a
 *  countdown opens the match and ends each of the player's pauses. */
export interface TrainingClock {
  /** The world of a fresh match shows: its countdown begins. */
  begin(): void;
  pause(): void;
  resume(): void;
  /** Runs at once, for an order that takes a step to land. */
  runNow(): void;
  /** Once a frame. While something else holds the clock (`held`), a countdown starts over. */
  frame(held: boolean): void;
  /** Null while the match runs, and before its world shows. */
  hold(): TrainingHold | null;
  /** Whether a pause waits for the player, as against a countdown that runs by itself. */
  paused(): boolean;
  /** Whether the match takes orders. */
  running(): boolean;
  /** Whether the match has not begun. */
  opening(): boolean;
}

/** `fresh` for a match from its start, whose `driver` stands; a restored one goes on as its driver does. */
export function createTrainingClock(
  driver: Pick<SessionDriver, 'paused' | 'setPaused'>,
  fresh: boolean,
  now: () => number = () => performance.now(),
): TrainingClock {
  let state: State = { kind: fresh ? 'waiting' : driver.paused ? 'paused' : 'running' };
  const count = (cause: 'start' | 'resume'): void => {
    state = { kind: 'countdown', cause, endsAt: now() + RANKED_COUNTDOWN_MS };
  };
  const opening = (): boolean =>
    state.kind === 'waiting' || (state.kind === 'countdown' && state.cause === 'start');
  const runNow = (): void => {
    state = { kind: 'running' };
    driver.setPaused(false);
  };
  return {
    begin() {
      if (state.kind === 'waiting') count('start');
    },
    pause() {
      if (opening()) return;
      state = { kind: 'paused' };
      driver.setPaused(true);
    },
    resume() {
      if (state.kind === 'paused') count('resume');
    },
    runNow,
    frame(held) {
      if (state.kind !== 'countdown') return;
      if (held) count(state.cause);
      else if (now() >= state.endsAt) runNow();
    },
    hold() {
      if (state.kind === 'paused') return { kind: 'paused' };
      if (state.kind !== 'countdown') return null;
      return { kind: 'countdown', cause: state.cause, seconds: secondsUntil(state.endsAt, now()) };
    },
    paused: () => state.kind === 'paused',
    running: () => state.kind === 'running',
    opening,
  };
}
