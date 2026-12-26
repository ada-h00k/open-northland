import { GROUND_CLIMATES } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { climateLane } from '../../src/map/climates.js';

const ROWS = [
  { editName: 'meadow 01', editGroups: ['meadow all', 'meadow green'] },
  { editName: 'dune 01', editGroups: ['desertBrown 3x3', 'desertBrown all'] },
  { editName: 'drift 01', editGroups: ['snow buildable 2x2', 'snow all'] },
];

describe('the countries of a map', () => {
  it('are told by the group of the pattern painted on each cell', () => {
    const patterns = ['drift 01', 'meadow 01', 'dune 01', 'painted by nobody'];
    const lane = climateLane({ patterns, a: Uint16Array.from([0, 1, 2, 3]) }, ROWS);
    expect([...(lane ?? [])].map((climate) => GROUND_CLIMATES[climate])).toEqual([
      'snow',
      'temperate',
      'desert',
      'temperate',
    ]);
  });

  it('take no lane on a map that is temperate all over', () => {
    expect(climateLane({ patterns: ['meadow 01'], a: Uint16Array.from([0, 0]) }, ROWS)).toBeUndefined();
  });
});
