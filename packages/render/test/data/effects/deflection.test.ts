import { type Entity, fx } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { Deflections, deflectionPose, deflectionTicks } from '../../../src/data/effects/deflection.js';
import { SHOT_STRIKE_HEIGHT_PX } from '../../../src/data/scene/projectiles/arc.js';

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
  const FEET_PX = 25;
  const missed = (projectile: number) => ({
    kind: 'projectileMissed' as const,
    projectile: projectile as Entity,
    shooter: 7 as Entity,
    munitionType: 1,
    missSounds: {},
    at: { hx: 8, hy: 4 },
  });

  it('stands in the ground at the feet of an agile body that dodged it, nose down', () => {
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
    // It drops from the height it came in at and stays close to the point it was aimed at.
    const pose = { dx: 0, dy: 0, lift: 0, spin: 0, alpha: 0 };
    if (arrow === undefined) throw new Error('no arrow');
    deflectionPose(arrow, 0, pose);
    expect(pose.lift).toBe(SHOT_STRIKE_HEIGHT_PX);
    const glanced = deflectionTicks({});
    deflectionPose(arrow, glanced, pose);
    expect(pose.alpha).toBe(1);
    expect(pose.lift).toBeLessThan(SHOT_STRIKE_HEIGHT_PX);
    expect(pose.dy).toBeGreaterThan(0); // in front of him
    expect(Math.hypot(pose.dx, pose.dy)).toBeLessThan(FEET_PX);
    // It outlasts a glancing arrow, then goes too.
    deflections.expire(glanced);
    expect(deflections.values).toHaveLength(1);
    deflections.expire(deflectionTicks(arrow));
    expect(deflections.values).toHaveLength(0);
  });
});
