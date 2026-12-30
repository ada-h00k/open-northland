import type { MatchOutcome, PlayerCommand, SimEvent } from '@open-northland/sim';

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
