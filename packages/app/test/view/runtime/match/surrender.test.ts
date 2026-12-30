import { describe, expect, it } from 'vitest';
import { createSeatSurrender } from '../../../../src/view/runtime/match/surrender.js';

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
