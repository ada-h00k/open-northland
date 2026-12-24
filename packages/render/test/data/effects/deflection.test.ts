import type { Entity } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { Deflections } from '../../../src/data/effects/deflection.js';

describe('a blocked missile', () => {
  it('draws the shape of the munition that was blocked, not only of the man who loosed it', () => {
    const BOLT = 6;
    const bolt = { length: 1, thickness: 2 };
    const deflections = new Deflections();
    deflections.ingest(
      [
        {
          kind: 'arrowBlocked',
          projectile: 5 as Entity,
          shooter: 7 as Entity,
          target: 8 as Entity,
          munitionType: BOLT,
          soundType: 0,
          at: { hx: 4, hy: 4 },
        },
      ],
      0,
      (shooter, munition) => (shooter === 7 && munition === BOLT ? bolt : undefined),
    );
    expect(deflections.values.map((d) => d.shape)).toEqual([bolt]);
  });
});
