import { describe, expect, it } from 'vitest';
import { fittingLayout, stockCounterWidth } from '../../../../src/hud/dom/system/summary-fit.js';

describe('fittingLayout', () => {
  const WIDTHS = [600, 500, 400];

  it('takes the widest layout the room holds, and the narrowest when none fits', () => {
    expect([700, 550, 450, 100].map((room) => fittingLayout(WIDTHS, room, 0))).toEqual([0, 1, 2, 2]);
  });

  it('opens up only with room to spare, so a figure at the edge does not flip the bar', () => {
    expect(fittingLayout(WIDTHS, 605, 1)).toBe(1);
    expect(fittingLayout(WIDTHS, 640, 1)).toBe(0);
    expect(fittingLayout(WIDTHS, 640, 2)).toBe(0);
  });
});

describe('stockCounterWidth', () => {
  it('keeps one width up to a thousand units', () => {
    expect(stockCounterWidth(0, false)).toBe(stockCounterWidth(999, false));
    expect(stockCounterWidth(1000, false)).toBeGreaterThan(stockCounterWidth(999, false));
  });
});
