import { expect, it } from 'vitest';
import { canExpel, expulsionVotesNeeded, kickVotesNeeded } from '../src/index.js';

it.each([
  [1, 1],
  [4, 3],
  [5, 3],
])('needs a strict majority of %i other connected members: %i', (others, needed) => {
  expect(kickVotesNeeded(others)).toBe(needed);
});

it.each([
  [3, 2],
  [4, 3],
  [5, 3],
  [6, 4],
])('needs a strict majority of all %i players to put one of them out: %i', (players, needed) => {
  expect(canExpel(players)).toBe(true);
  expect(expulsionVotesNeeded(players)).toBe(needed);
});

it('lets nobody put out the other of two', () => {
  expect(canExpel(2)).toBe(false);
});
