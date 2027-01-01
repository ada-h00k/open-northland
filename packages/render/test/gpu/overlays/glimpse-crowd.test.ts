import { describe, expect, it } from 'vitest';
import { crowdShares } from '../../../src/gpu/overlays/glimpse-crowd.js';

const FAR = 10_000;
const CROWD = 30;

describe('the share of his light a hidden man keeps in a crowd', () => {
  it('is all of it alone, half among four, and never falls to nothing', () => {
    expect(
      crowdShares([
        { x: 0, y: 0 },
        { x: FAR, y: 0 },
      ]),
    ).toEqual([1, 1]);
    const four = [0, 1, 2, 3].map((i) => ({ x: i, y: -i }));
    expect(crowdShares([...four, { x: FAR, y: 0 }])).toEqual([0.5, 0.5, 0.5, 0.5, 1]);
    const [packed] = crowdShares(Array.from({ length: CROWD }, () => ({ x: 0, y: 0 })));
    expect(packed).toBeGreaterThan(1 / Math.sqrt(CROWD));
    expect(packed).toBeLessThan(0.5);
  });
});
