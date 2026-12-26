import { type Entity, fx } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { DEFLECTION_TICKS, Deflections } from '../../../src/data/effects/deflection.js';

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

describe('an arrow that wounded nobody', () => {
  const missed = (projectile: number) => ({
    kind: 'projectileMissed' as const,
    projectile: projectile as Entity,
    shooter: 7 as Entity,
    munitionType: 1,
    missSounds: {},
    at: { hx: 8, hy: 4 },
  });

  it('stands in the ground, nose down, only when an agile body let it by', () => {
    const y = fx.fromInt(2);
    const stuck = { from: { x: fx.fromInt(1), y }, at: { x: fx.fromInt(3), y } };
    const deflections = new Deflections();
    deflections.ingest([missed(5), { ...missed(6), stuck }], 0);
    const [arrow] = deflections.values;
    expect(deflections.values).toHaveLength(1);
    expect(arrow).toMatchObject({ projectile: 6, stuck: { x: 3, y: 2 } });
    // It flew due east, so its nose points down and to the right.
    expect(arrow?.heading).toBeGreaterThan(0);
    expect(arrow?.heading).toBeLessThan(Math.PI / 2);
    // It outlasts a glancing arrow, then goes too.
    deflections.expire(DEFLECTION_TICKS);
    expect(deflections.values).toHaveLength(1);
    deflections.expire(10 * DEFLECTION_TICKS);
    expect(deflections.values).toHaveLength(0);
  });
});
