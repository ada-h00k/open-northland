import { MAP_PLAYER_COLOR_COUNT, PLAYER_COLOR_NAMES } from '@open-northland/data';
import { FOG_MODE } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { RANKED_COLOR_COUNT, RANKED_FOG, RANKED_RANDOM_COLORS, rankedColors } from '../src/ranked-match.js';

it('ranked games play the classic map with fog of war', () => {
  expect(RANKED_FOG).toBe(FOG_MODE.CLASSIC_FOG_OF_WAR);
});

describe('the colours of a ranked match', () => {
  const [BLUE, RED, YELLOW, CYAN, PINK] = [0, 1, 2, 3, 15];
  const first = () => 0;
  const last = (below: number) => below - 1;

  it('are those the game draws, a random one being of the original’s', () => {
    expect(RANKED_COLOR_COUNT).toBe(PLAYER_COLOR_NAMES.length);
    expect(RANKED_RANDOM_COLORS).toBe(MAP_PLAYER_COLOR_COUNT);
  });

  it('are the players’ choices, and for a random one a colour nobody on the map wears', () => {
    expect(rankedColors([PINK, RED], [], first).players).toEqual([PINK, RED]);
    expect(rankedColors([null, BLUE], [RED], first)).toEqual({ players: [YELLOW, BLUE], camps: new Map() });
    expect(rankedColors([null, null], [BLUE], first).players).toEqual([RED, YELLOW]);
    expect(rankedColors([null, null], [], last).players).toEqual([9, 8]);
    const originals = Array.from({ length: RANKED_RANDOM_COLORS }, (_, color) => color);
    expect(rankedColors([null, PINK], originals, last).players).toEqual([RANKED_COLOR_COUNT - 1, PINK]);
  });

  it('give the map’s own camps in a player’s colour another, camps of one colour the same', () => {
    const { players, camps } = rankedColors([RED, BLUE], [RED, YELLOW, RED], first);
    expect(players).toEqual([RED, BLUE]);
    expect(camps).toEqual(new Map([[RED, CYAN]]));
  });
});
