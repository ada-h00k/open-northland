import { describe, expect, it } from 'vitest';
import { readWorkedBatch } from '../../../../src/data/scene/snapshot-readers/index.js';

const building = (...cycles: object[]) => ({ Building: {}, Production: { cycles } });

describe('readWorkedBatch', () => {
  it('follows one craftsman of several, whichever batch is the older', () => {
    const batches = [
      { operator: 9, startedAt: 40, duration: 400 },
      { operator: 4, startedAt: 90, duration: 380 },
    ];
    expect(readWorkedBatch(building(...batches))).toEqual({ from: 90, ticks: 380 });
  });

  it('passes over a batch that waits for its craftsman', () => {
    const waiting = { operator: 4, elapsed: 30, duration: 400 };
    expect(readWorkedBatch(building(waiting))).toBeUndefined();
    expect(readWorkedBatch(building(waiting, { operator: 9, startedAt: 40, duration: 400 }))).toEqual({
      from: 40,
      ticks: 400,
    });
    expect(readWorkedBatch({ Building: {} })).toBeUndefined();
  });
});
