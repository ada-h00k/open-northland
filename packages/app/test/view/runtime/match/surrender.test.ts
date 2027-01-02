import type { MatchOutcome } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { createMatchSurrender, createSeatSurrender } from '../../../../src/view/runtime/match/surrender.js';

const SEAT = 1;
const RIVAL = 0;

function mount() {
  const steps: string[] = [];
  const surrender = createSeatSurrender({
    player: SEAT,
    mayStart: () => true,
    submit: (command) => steps.push(`submit ${command.kind}`),
    onStarted: () => steps.push('started'),
    onDecided: (outcome) => steps.push(outcome),
  });
  return { steps, surrender };
}

describe('seat surrender', () => {
  it('orders the surrender once and answers only the verdict of its own seat', () => {
    const { steps, surrender } = mount();
    surrender.start();
    expect(surrender.available()).toBe(false);
    surrender.start();
    surrender.onEvents([
      { kind: 'playerDefeated', player: RIVAL },
      { kind: 'playerWon', player: SEAT, scripted: true },
    ]);
    expect(steps).toEqual(['submit surrender', 'started']);
    expect(surrender.gaveUp()).toBe(false);

    surrender.onEvents([{ kind: 'playerDefeated', player: SEAT }]);
    surrender.onEvents([{ kind: 'playerDefeated', player: SEAT }]);
    expect(steps).toEqual(['submit surrender', 'started', 'defeat']);
    expect(surrender.gaveUp()).toBe(true);
    expect(surrender.available()).toBe(false);
  });

  it('gives nothing up when the seat won before its order arrived', () => {
    const { steps, surrender } = mount();
    surrender.start();
    surrender.onEvents([{ kind: 'playerWon', player: SEAT }]);
    expect(steps.at(-1)).toBe('victory');
    expect(surrender.gaveUp()).toBe(false);
  });
});

describe('match surrender', () => {
  const surrenderUnder = (sharedClock: boolean, rival: MatchOutcome = 'undecided') => {
    const steps: string[] = [];
    const surrender = createMatchSurrender({
      host: { matchOutcome: (seat) => (seat === RIVAL ? rival : 'undecided') },
      seat: { player: SEAT, watching: () => false, startWatching: () => steps.push('watch') },
      seats: () => [RIVAL, SEAT],
      sharedClock,
      submit: (command) => steps.push(`submit ${command.kind}`),
      driver: { setPaused: (paused) => steps.push(`paused ${paused}`) },
      pauseHolds: { isHeld: () => false },
      handSeatBack: () => steps.push('seat back'),
      finish: (outcome) => steps.push(outcome),
    });
    return { steps, surrender };
  };
  const defeated = [{ kind: 'playerDefeated', player: SEAT }] as const;

  it('watches on under a shared clock and hands the seat back only with the verdict', () => {
    const { steps, surrender } = surrenderUnder(true);
    surrender.start();
    expect(steps).toEqual(['submit surrender', 'watch']);
    surrender.onEvents(defeated);
    expect(steps.at(-1)).toBe('seat back');
  });

  it("lets the player's own clock run the order and ends the match for him", () => {
    const { steps, surrender } = surrenderUnder(false);
    surrender.start();
    surrender.onEvents(defeated);
    expect(steps).toEqual(['submit surrender', 'paused false', 'defeat']);
    expect(surrenderUnder(false, 'defeat').surrender.available()).toBe(false);
  });
});
