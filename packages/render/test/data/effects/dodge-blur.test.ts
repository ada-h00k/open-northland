import { describe, expect, it } from 'vitest';
import {
  BLUR_COPIES,
  blurCopyPose,
  DODGE_BLUR_TICKS,
  dodgeBlurOpen,
  dodgeBlurStart,
} from '../../../src/data/effects/dodge-blur.js';

describe('dodge blur', () => {
  it('opens fully, closes again and shows nothing outside its life', () => {
    expect(dodgeBlurOpen(0)).toBe(0);
    expect(dodgeBlurOpen(DODGE_BLUR_TICKS / 3)).toBe(1);
    expect(dodgeBlurOpen(DODGE_BLUR_TICKS - 1)).toBeGreaterThan(0);
    expect(dodgeBlurOpen(DODGE_BLUR_TICKS)).toBe(0);
  });

  it('goes on from where a running blur stands when another arrow misses', () => {
    const closing = dodgeBlurOpen(DODGE_BLUR_TICKS - 3);
    const start = dodgeBlurStart(100, closing);
    expect(closing).toBeLessThan(1);
    expect(dodgeBlurOpen(100 - start)).toBeCloseTo(closing);
  });

  it('spreads the copies to both sides of the body', () => {
    const at = BLUR_COPIES.map((_, i) => {
      const pose = { dx: 0, alpha: 0 };
      blurCopyPose(i, 1, 0, pose);
      return pose;
    });
    expect(Math.min(...at.map((p) => p.dx))).toBeLessThan(-10);
    expect(Math.max(...at.map((p) => p.dx))).toBeGreaterThan(10);
    expect(at.every((p) => p.alpha > 0 && p.alpha < 1)).toBe(true);
  });
});
