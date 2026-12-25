import { describe, expect, it } from 'vitest';
import { type HalfCellNode, hexDistance } from '../../../src/nav/halfcell.js';
import { straightSteps } from '../../../src/systems/vehicles/sea-course.js';

describe('straightSteps', () => {
  it('leads to every node round a start by single steps, and no more of them than the way is long', () => {
    const REACH = 9;
    for (const from of [
      { hx: 20, hy: 20 },
      { hx: 20, hy: 21 },
    ]) {
      for (let hy = from.hy - REACH; hy <= from.hy + REACH; hy++) {
        for (let hx = from.hx - REACH; hx <= from.hx + REACH; hx++) {
          const to = { hx, hy };
          const steps = straightSteps(from, to);
          expect(steps).toHaveLength(hexDistance(from, to));
          if (steps.length > 0) expect(steps.at(-1)).toEqual(to);
          let at: HalfCellNode = from;
          for (const step of steps) {
            expect(hexDistance(at, step)).toBe(1);
            at = step;
          }
        }
      }
    }
  });
});
