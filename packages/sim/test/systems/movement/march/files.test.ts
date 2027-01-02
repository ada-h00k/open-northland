import { describe, expect, it } from 'vitest';
import type { NodeId } from '../../../../src/nav/terrain/index.js';
import { type Marcher, marchFiles } from '../../../../src/systems/movement/march/files.js';
import { terrainOf } from '../../../fixtures/terrain.js';
import { field } from './support.js';

/** A march due east along row 20, from column 10 to column 90. */
const terrain = terrainOf(field(120, 40));
const guide: NodeId[] = Array.from({ length: 81 }, (_, i) => terrain.nodeAt(10 + i, 20));

/** Two ranks of three: the front rank stands farther east, rows 18, 20 and 22 lie from left to right. */
const STARTS = [
  { x: 10, y: 18 },
  { x: 10, y: 20 },
  { x: 10, y: 22 },
  { x: 12, y: 18 },
  { x: 12, y: 20 },
  { x: 12, y: 22 },
];

/** Man `i` is sent to the place of man `sent[i]`, eighty nodes east. */
function band(sent: readonly number[]): Marcher[] {
  return STARTS.map(({ x, y }, key) => {
    const to = STARTS[sent[key] ?? 0] ?? { x, y };
    return { key, start: terrain.nodeAt(x, y), goal: terrain.nodeAt(to.x + 80, to.y) };
  });
}

describe('the files of a march', () => {
  it('deals the men out from the left and gives the front man of a file its farthest place', () => {
    // The order would have crossed every man over.
    const files = marchFiles(terrain, guide, band([5, 4, 3, 2, 1, 0]), true);
    const dealt = files.flatMap(({ men }) =>
      men.map(({ key, goal }) => ({ key, x: terrain.xOf(goal), y: terrain.yOf(goal) })),
    );
    expect(dealt.sort((a, b) => a.key - b.key)).toEqual(
      STARTS.map(({ x, y }, key) => ({ key, x: x + 80, y })),
    );
    for (const { men, farthest } of files) expect(farthest).toBe(men[0]?.goal);
  });

  it('leaves every man the place he was sent to when they are not interchangeable', () => {
    const sent = [5, 4, 3, 2, 1, 0];
    const marchers = band(sent);
    const files = marchFiles(terrain, guide, marchers, false);
    for (const man of files.flatMap(({ men }) => men)) expect(man.goal).toBe(marchers[man.key]?.goal);
  });
});
