import type { SessionDriver } from '@open-northland/lockstep';
import type { MatchOutcome, PlayerCommand, SimEvent } from '@open-northland/sim';
import type { SessionHost } from '@open-northland/world/session/index';
import type { PauseHolds } from '../pause-holds.js';
import type { LocalSeat } from '../seat/local-seat.js';

export interface SeatSurrenderDeps {
  readonly player: number;
  /** Whether the seat still commands and has something to give up. */
  readonly mayStart: () => boolean;
  readonly submit: (command: PlayerCommand) => void;
  /** Runs once the order is out, before the world has decided it. */
  readonly onStarted: () => void;
  readonly onDecided: (outcome: MatchOutcome) => void;
}

export interface SeatSurrender {
  available(): boolean;
  start(): void;
  /** Whether the seat was lost by giving it up. */
  gaveUp(): boolean;
  onEvents(events: readonly SimEvent[]): void;
}

/** Giving a match up: the order goes out while the seat still commands, and `onDecided` follows only once
 *  the world has the seat's verdict. */
export function createSeatSurrender(deps: SeatSurrenderDeps): SeatSurrender {
  let awaitingVerdict = false;
  let lost = false;
  const available = (): boolean => !awaitingVerdict && !lost && deps.mayStart();
  return {
    available,
    start(): void {
      if (!available()) return;
      deps.submit({ kind: 'surrender', player: deps.player });
      awaitingVerdict = true;
      deps.onStarted();
    },
    gaveUp: () => lost,
    onEvents(events): void {
      if (!awaitingVerdict) return;
      for (const event of events) {
        if (event.kind !== 'playerDefeated' && event.kind !== 'playerWon') continue;
        // A script's announcement under a goal table decides nothing until the table's check.
        if (event.player !== deps.player || event.scripted === true) continue;
        awaitingVerdict = false;
        lost = event.kind === 'playerDefeated';
        deps.onDecided(lost ? 'defeat' : 'victory');
        return;
      }
    },
  };
}

export interface MatchSurrenderDeps {
  readonly host: Pick<SessionHost, 'matchOutcome'>;
  readonly seat: Pick<LocalSeat, 'player' | 'watching' | 'startWatching'>;
  /** The seats that play the match. */
  readonly seats: () => readonly number[];
  readonly sharedClock: boolean;
  readonly submit: (command: PlayerCommand) => void;
  readonly driver: Pick<SessionDriver, 'setPaused'>;
  readonly pauseHolds: Pick<PauseHolds, 'isHeld'>;
  /** Gives the seat back to the room of a shared clock. */
  readonly handSeatBack: () => void;
  /** Shows the verdict on this machine. */
  readonly finish: (outcome: MatchOutcome) => void;
}

/** The {@link SeatSurrender} of the seat at the screen: under a shared clock the player watches on, on his own
 *  clock the match ends for him. */
export function createMatchSurrender(deps: MatchSurrenderDeps): SeatSurrender {
  const { host, seat, submit } = deps;
  const { player } = seat;
  const undecided = (each: number): boolean => host.matchOutcome(each) === 'undecided';
  if (deps.sharedClock)
    return createSeatSurrender({
      player,
      submit,
      mayStart: () => !seat.watching() && undecided(player),
      onStarted: seat.startWatching,
      // The relay names a command's seat as it arrives, so a seat handed back before the verdict would
      // leave the surrender unsent.
      onDecided: deps.handSeatBack,
    });
  return createSeatSurrender({
    player,
    submit,
    mayStart: () => undecided(player) && deps.seats().some((each) => each !== player && undecided(each)),
    // The order takes a step to land, which a game the player had paused never makes.
    onStarted: () => {
      if (!deps.pauseHolds.isHeld()) deps.driver.setPaused(false);
    },
    // The match goes on without this seat, so nothing later would end it for the player.
    onDecided: deps.finish,
  });
}
