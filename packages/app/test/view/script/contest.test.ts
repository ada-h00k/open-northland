import { messages } from '@open-northland/i18n';
import type { ContestStanding } from '@open-northland/sim';
import { TICKS_PER_SECOND } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  type ContestNaming,
  contestNoticesOf,
  contestRow,
  createContestRows,
} from '../../../src/view/script/contest.js';

const NOW = 1000 * TICKS_PER_SECOND;
const HELD_SECONDS = 135;
const standing = (player: number, points: number, held = false): ContestStanding => ({
  player,
  stringId: 1,
  extra: 0,
  points,
  need: 10,
  ground: true,
  ...(held ? { heldSinceTick: NOW - HELD_SECONDS * TICKS_PER_SECOND } : {}),
});
/** Seats 4 and 5 are allies. */
const naming = (self: number | null, text = 'Diamonds: %d/10'): ContestNaming => ({
  self: () => self,
  seatName: (player) => `Olaf${player}`,
  seatColour: () => '#ffffff',
  allied: (a, b) => a + b === 9,
  mapText: () => text,
});

describe('contestRow', () => {
  it('lists the viewer first, then his allies and rivals, each with his score and time on the ground', () => {
    const row = contestRow([standing(0, 3, true), standing(4, 1), standing(5, 2)], naming(5), NOW);
    expect(row).toMatchObject({
      label: 'Diamonds',
      seats: [
        { name: 'Olaf5', relation: 'self', score: '2/10', held: null },
        { name: 'Olaf4', relation: 'ally', score: '1/10', held: null },
        { name: 'Olaf0', relation: 'rival', score: '3/10', held: '02:15' },
      ],
    });
  });

  it('keeps the map’s own words after the count, and a zero that stands for tens', () => {
    const row = contestRow([standing(0, 0), standing(1, 3)], naming(null, 'Dug: %d0 percent'), NOW);
    expect(row).toMatchObject({
      label: 'Dug',
      seats: [
        { relation: null, score: '0 percent' },
        { relation: null, score: '30 percent' },
      ],
    });
  });
});

describe('createContestRows', () => {
  it('keeps its list until the tick or the viewer changes', () => {
    let self: number | null = 0;
    const rowsOf = createContestRows({ ...naming(0), self: () => self });
    const standings = [standing(0, 3, true), standing(1, 1)];
    const rest = [{ kind: 'text', text: 'Hold out' }] as const;
    const rows = rowsOf(standings, rest, NOW);
    expect(rows).toMatchObject([{ kind: 'contest' }, rest[0]]);
    expect(rowsOf(standings, rest, NOW)).toBe(rows);
    expect(rowsOf(standings, rest, NOW + TICKS_PER_SECOND)[0]).toMatchObject({
      seats: [{ held: '02:16' }, {}],
    });
    self = null;
    expect(rowsOf(standings, rest, NOW + TICKS_PER_SECOND)[0]).toMatchObject({
      seats: [{ relation: null }, { relation: null }],
    });
  });
});

describe('contestNoticesOf', () => {
  const copy = messages().hud.missionBook.contest;
  const read = (self: number | null, ...standings: ContestStanding[]) =>
    contestNoticesOf([{ kind: 'contestPoints', standings }], naming(self));

  it('says whose point it is, and names no side to a viewer who only watches', () => {
    expect(read(0, standing(0, 3))).toEqual([{ title: copy.pointGained.self, detail: `${copy.you}: 3/10` }]);
    expect(read(5, standing(0, 3))).toEqual([{ title: copy.pointGained.rival, detail: 'Olaf0: 3/10' }]);
    expect(read(null, standing(0, 3))).toEqual([{ title: copy.pointGained.watched, detail: 'Olaf0: 3/10' }]);
  });

  it('tells points that fell together in one notice', () => {
    expect(read(5, standing(0, 3), standing(5, 1))).toEqual([
      { title: copy.pointsGained, detail: `Olaf0: 3/10, ${copy.you}: 1/10` },
    ]);
  });
});
