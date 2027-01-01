import type { BlazeSize } from '@open-northland/data';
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
import { assignSettlerFields } from '../../../src/data/scene/build/collect-fields.js';
import { newDrawItem } from '../../../src/data/scene/draw-item.js';

const MAN = { height: 38, width: 24 };
const LONG = 100;
/** Whole numbers a shader's float still tells apart. */
const FLOAT_WHOLE = 2 ** 24;

const blank = (): BlazePose => ({
  fire: 'small',
  size: 1,
  fires: 1,
  gap: 0,
  scaleX: 1,
  scaleY: 1,
  lean: 0,
  alpha: 0,
  frontAlpha: 0,
});

/** The fire of `size` that has settled on a body this tall and wide. */
function settled(size: BlazeSize, body: { height: number; width: number } = MAN, armed = true): BlazePose {
  const blaze = caughtBlaze(size, 10, 0);
  easeBlaze(blaze, size, 10, LONG);
  followBody(blaze, 0, body.height, body.width);
  const pose = blank();
  poseBlaze(blaze, armed, pose);
  return pose;
}

describe('fire on a body', () => {
  it('burns higher and with its own flames when big', () => {
    const small = settled('small');
    const big = settled('big');
    expect([small.fire, big.fire]).toEqual(['small', 'big']);
    expect(big.scaleY).toBeGreaterThan(small.scaleY);
    expect(big.frontAlpha).toBeGreaterThan(small.frontAlpha);
  });

  it('spreads along a long beast, and not along a raised weapon', () => {
    const long = { height: MAN.height, width: 3 * MAN.width };
    expect(settled('small', long, false).fires).toBeGreaterThan(1);
    expect(settled('small', long).fires).toBe(1);
    expect(settled('small', { height: 2 * MAN.height, width: MAN.width }).size).toBeLessThan(1.2);
  });

  it('trails a body that runs, and stands straight on one that does not', () => {
    const blaze = caughtBlaze('big', 10, 0);
    const pose = blank();
    for (let tick = 0; tick <= LONG; tick++) {
      easeBlaze(blaze, 'big', 10, tick);
      followBody(blaze, 4 * tick, MAN.height, MAN.width);
    }
    poseBlaze(blaze, true, pose);
    expect(pose.lean, 'to the left of one running right').toBeGreaterThan(0);
    expect(settled('small').lean).toBe(0);
  });

  it('catches on a body the scene draws, and leaves the one it is gone from', () => {
    const heatOf = (components: Record<string, unknown>) => {
      const item = newDrawItem('settler', 7, 0, 0, 0, 'idle');
      assignSettlerFields(item, components, null, undefined, 0, undefined, undefined);
      return item.ablaze;
    };
    expect(heatOf({ Ablaze: { size: 'big', pending: 100, perSecond: 25 } })).toBe(burnHeat('big', 100, 25));
    expect(heatOf({})).toBeUndefined();
  });

  it('flares up at a further fiery blow, not as it burns off, and dies down once out', () => {
    const blaze = caughtBlaze('big', 100, 0);
    easeBlaze(blaze, 'big', 80, LONG);
    expect(blazeFlare(blaze)).toBe(0);
    easeBlaze(blaze, 'big', 120, LONG + 1);
    expect(blazeFlare(blaze)).toBeGreaterThan(0);
    easeBlaze(blaze, 'big', 110, 1);
    easeBlaze(blaze, 'big', 110, LONG);
    expect(blazeFlare(blaze), 'after the clock was set back').toBe(0);
    easeBlaze(blaze, null, 0, LONG + 2);
    expect(blaze.level).toBeGreaterThan(0);
    easeBlaze(blaze, null, 0, 2 * LONG);
    expect(blaze.level).toBe(0);
  });
});

describe('the light of a fire on its body', () => {
  it('flickers, is brighter on a big fire and dies with the last of it', () => {
    const steps = new Set(
      Array.from({ length: LONG }, (_, tick) => packedBurn({ ref: 7, ablaze: 1 }, tick / 4)),
    );
    expect(steps.size).toBeGreaterThan(1);
    expect(burnHeat('big', 100, 10)).toBeGreaterThan(burnHeat('small', 100, 10));
    expect(burnHeat('big', 1, 10)).toBeLessThan(burnHeat('big', 100, 10));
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
