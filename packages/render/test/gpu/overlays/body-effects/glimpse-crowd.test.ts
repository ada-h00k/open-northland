import { describe, expect, it } from 'vitest';
import { crowdShares } from '../../../../src/gpu/overlays/body-effects/glimpse-crowd.js';

const FAR = 10_000;
const CROWD = 30;

describe('the share of his light a hidden man keeps in a crowd', () => {
  it('is all of it alone, less among four, and never falls to nothing', () => {
    expect(
      crowdShares([
        { x: 0, y: 0 },
        { x: FAR, y: 0 },
      ]),
    ).toEqual([1, 1]);
    const four = [0, 1, 2, 3].map((i) => ({ x: i, y: -i }));
    const [among, , , , apart] = crowdShares([...four, { x: FAR, y: 0 }]);
    expect(among).toBeLessThan(1);
    expect(apart).toBe(1);
    const sharesOf = (count: number) => crowdShares(Array.from({ length: count }, () => ({ x: 0, y: 0 })));
    const [packed] = sharesOf(CROWD);
    expect(packed).toBeLessThan(among ?? 0);
    expect(sharesOf(2 * CROWD)[0]).toBe(packed);
  });
});
