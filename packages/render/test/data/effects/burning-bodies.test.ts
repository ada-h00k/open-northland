import { components } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  type BlazePose,
  BURN_STEPS,
  blazeFlare,
  burnHeat,
  caughtBlaze,
  easeBlaze,
  followBody,
  packedBurn,
  poseBlaze,
} from '../../../src/data/effects/burning-bodies.js';
import { SHOCK_COAT, SHOCK_UNIT } from '../../../src/data/effects/shock.js';

const { WOUND_STRENGTH_STEPS } = components;
const MAN = { height: 38, width: 24 };
const LONG = 100;
/** Whole numbers a shader's float still tells apart. */
const FLOAT_WHOLE = 2 ** 24;

const blank = (): BlazePose => ({
  fire: 'faint',
  size: 1,
  fires: 1,
  gap: 0,
  scaleX: 1,
  scaleY: 1,
  lean: 0,
  alpha: 0,
  frontAlpha: 0,
});

/** The fire that has settled at `strength` on a body of this size. */
function settled(strength: number, body: { height: number; width: number } = MAN, armed = true): BlazePose {
  const blaze = caughtBlaze(10, 0);
  easeBlaze(blaze, strength, 10, LONG);
  followBody(blaze, 0, body.height, body.width);
  const pose = blank();
  poseBlaze(blaze, armed, pose);
  return pose;
}

describe('fire on a body', () => {
  it('burns with the strong flames once strong, and higher within each', () => {
    const poses = Array.from({ length: WOUND_STRENGTH_STEPS }, (_, i) => settled(i + 1));
    expect(poses[0]?.fire).toBe('faint');
    expect(poses.at(-1)?.fire).toBe('strong');
    for (const fire of ['faint', 'strong'] as const) {
      const heights = poses.filter((pose) => pose.fire === fire).map((pose) => pose.scaleY);
      expect(heights.length).toBeGreaterThan(1);
      expect(heights).toEqual([...heights].sort((a, b) => a - b));
    }
  });

  it('spreads along a long beast, and not along a raised weapon', () => {
    const long = { height: MAN.height, width: 3 * MAN.width };
    expect(settled(3, long, false).fires).toBeGreaterThan(1);
    expect(settled(3, long).fires).toBe(1);
    expect(settled(3, { height: 2 * MAN.height, width: MAN.width }).size).toBeLessThan(1.2);
  });

  it('trails a body that runs, and stands straight on one that does not', () => {
    const blaze = caughtBlaze(10, 0);
    const pose = blank();
    for (let tick = 0; tick <= LONG; tick++) {
      easeBlaze(blaze, 3, 10, tick);
      followBody(blaze, 4 * tick, MAN.height, MAN.width);
    }
    poseBlaze(blaze, true, pose);
    expect(pose.lean, 'to the left of one running right').toBeGreaterThan(0);
    expect(settled(3).lean).toBe(0);
  });

  it('flares up at a further fiery blow, not as it burns off, and dies down once out', () => {
    const blaze = caughtBlaze(100, 0);
    easeBlaze(blaze, 3, 80, LONG);
    expect(blazeFlare(blaze)).toBe(0);
    easeBlaze(blaze, 3, 120, LONG + 1);
    expect(blazeFlare(blaze)).toBeGreaterThan(0);
    easeBlaze(blaze, 3, 110, 1);
    easeBlaze(blaze, 3, 110, LONG);
    expect(blazeFlare(blaze), 'after the clock was set back').toBe(0);
    easeBlaze(blaze, 0, 0, LONG + 2);
    expect(blaze.level).toBeGreaterThan(0);
    easeBlaze(blaze, 0, 0, 2 * LONG);
    expect(blaze.level).toBe(0);
  });
});

describe('the light of a fire on its body', () => {
  it('flickers, grows with the strength and dies with the last of the fire', () => {
    const steps = new Set(
      Array.from({ length: LONG }, (_, tick) => packedBurn({ ref: 7, ablaze: 1 }, tick / 4)),
    );
    expect(steps.size).toBeGreaterThan(1);
    expect(burnHeat(WOUND_STRENGTH_STEPS, 100, 10)).toBeGreaterThan(burnHeat(1, 100, 10));
    expect(burnHeat(3, 1, 10)).toBeLessThan(burnHeat(3, 100, 10));
    expect(packedBurn({ ref: 7 }, 0)).toBe(0);
  });

  it('packs past a shock within what a float holds, and gives way to one', () => {
    const faintest = packedBurn({ ref: 7, ablaze: 0.01 }, 0);
    expect(faintest).toBeGreaterThan(SHOCK_COAT.bones * SHOCK_UNIT);
    expect(faintest % SHOCK_UNIT).toBe(0);
    expect((SHOCK_COAT.bones + BURN_STEPS + 1) * SHOCK_UNIT).toBeLessThanOrEqual(FLOAT_WHOLE);
    expect(packedBurn({ ref: 7, ablaze: 1, shocked: true }, 0)).toBe(0);
  });
});
