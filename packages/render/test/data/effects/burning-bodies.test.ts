import { components } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  BODY_FLAMES,
  blazeFlare,
  bodyFlame,
  caughtBlaze,
  easeBlaze,
} from '../../../src/data/effects/burning-bodies.js';

const { WOUND_STRENGTH_STEPS } = components;
const MAN_PX = 38;
const LONG = 100;

/** The flames that show on a man whose fire has settled at `strength`. */
function settledFlames(strength: number) {
  const blaze = caughtBlaze(10, 0);
  easeBlaze(blaze, strength, 10, LONG);
  return Array.from({ length: BODY_FLAMES }, (_, i) => {
    const pose = { x: 0, y: 0, scale: 0, alpha: 0, behind: false };
    bodyFlame(blaze, MAN_PX, i, pose);
    return pose;
  }).filter((pose) => pose.alpha > 0);
}

describe('fire on a body', () => {
  it('stands on more of the body and higher the stronger it is', () => {
    const faint = settledFlames(1);
    const strong = settledFlames(WOUND_STRENGTH_STEPS);
    expect(faint.length).toBeGreaterThan(0);
    expect(strong).toHaveLength(BODY_FLAMES);
    expect(faint.length).toBeLessThan(strong.length);
    expect(strong[0]?.scale ?? 0).toBeGreaterThan(faint[0]?.scale ?? 0);
  });

  it('flares up at a further fiery blow, not as it burns off, and dies down once out', () => {
    const blaze = caughtBlaze(100, 0);
    easeBlaze(blaze, 3, 80, LONG);
    expect(blazeFlare(blaze)).toBe(1);
    easeBlaze(blaze, 3, 120, LONG + 1);
    expect(blazeFlare(blaze)).toBeGreaterThan(1);
    easeBlaze(blaze, 3, 110, 1);
    easeBlaze(blaze, 3, 110, LONG);
    expect(blazeFlare(blaze), 'after the clock was set back').toBe(1);
    easeBlaze(blaze, 0, 0, LONG + 2);
    expect(blaze.level).toBeGreaterThan(0);
    easeBlaze(blaze, 0, 0, 2 * LONG);
    expect(blaze.level).toBe(0);
  });
});
