import { describe, expect, it } from 'vitest';
import type { SeatPerson } from '../../../../../src/hud/statistics/seat-people.js';
import { composition, grownOver, homeless } from '../../../../../src/hud/statistics/tabs/people/summary.js';
import { historyOf, seatPerson } from '../../../../support/statistics.js';

const MINUTE = TICKS_PER_MINUTE;

function history(ticks: readonly number[], born: readonly number[]): PlayerHistoryView {
  return historyOf(ticks, { settlersBorn: born });
}

const ledger: Pick<PlayerLedger, 'settlersBorn' | 'humansDied'> = { settlersBorn: 9, humansDied: 4 };

describe('grownOver', () => {
});

describe('homeless', () => {
  it('lists the grown civilians without a home, never a soldier, a hero or a child', () => {
    const at = (id: number, kind: SeatPerson['kind'], housed: boolean): SeatPerson => ({
      id,
      kind,
      jobType: null,
      monster: false,
      female: false,
      fightPct: null,
      hunger: 'fed',
      housed,
      held: [],
    });
    const people = [
      at(1, 'woman', false),
      at(2, 'worker', false),
      at(3, 'civilian', false),
      at(4, 'worker', true),
      at(5, 'soldier', false),
      at(6, 'hero', false),
      at(7, 'child', false),
    ];
    expect(homeless(people)).toEqual([1, 2, 3]);
  });
});
