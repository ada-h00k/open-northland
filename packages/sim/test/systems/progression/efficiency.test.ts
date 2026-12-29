import { describe, expect, it } from 'vitest';
import {
  STROKE_HUNDREDTHS,
  strokesPerUnit,
  swingStepHundredths,
  unitStrokeHundredths,
} from '../../../src/systems/progression/efficiency.js';

const BARE = 100;
const WOODEN = 125;
const IRON = 200;

/** The strokes each of `units` in a row takes, what one leaves over counted toward the next. */
function strokesInARow(hundredths: number, units: number): number[] {
  let spare = 0;
  return Array.from({ length: units }, () => {
    const strokes = strokesPerUnit(hundredths, spare);
    spare += strokes * STROKE_HUNDREDTHS - hundredths;
    return strokes;
  });
}

describe('unitStrokeHundredths - what one unit costs in strokes', () => {
  it.each([
    ['bare hands', BARE, [1000, 666, 500]],
    ['a wooden tool', WOODEN, [800, 533, 400]],
    ['an iron tool', IRON, [500, 333, 250]],
  ])('halves over full experience with %s', (_, tool, hundredths) => {
    expect([0, 50, 100].map((pct) => unitStrokeHundredths(10, pct, tool))).toEqual(hundredths);
  });

  it('gets shorter with every percent, whatever the tool', () => {
    for (const tool of [BARE, WOODEN, IRON]) {
      for (let pct = 1; pct <= 100; pct++) {
        expect(unitStrokeHundredths(10, pct, tool)).toBeLessThan(unitStrokeHundredths(10, pct - 1, tool));
      }
    }
  });

  it('never drops below a whole stroke', () => {
    expect(unitStrokeHundredths(2, 100, IRON)).toBe(STROKE_HUNDREDTHS);
    expect(unitStrokeHundredths(1, 0, BARE)).toBe(STROKE_HUNDREDTHS);
  });
});

describe('strokesPerUnit - whole strokes, a part kept for the next unit', () => {
  it('spreads two and a half strokes over units of three and two', () => {
    expect(strokesInARow(250, 4)).toEqual([3, 2, 3, 2]);
  });

  it('comes to the exact cost over many units', () => {
    const total = strokesInARow(333, 100).reduce((sum, strokes) => sum + strokes, 0);
    expect(total).toBe(333);
  });
});

describe('swingStepHundredths - what one hammer swing is worth', () => {
  it.each([
    ['bare hands', BARE, [100, 150, 200]],
    ['a wooden tool', WOODEN, [125, 187, 250]],
    ['an iron tool', IRON, [200, 300, 400]],
  ])('doubles over full experience with %s', (_, tool, worth) => {
    expect([0, 50, 100].map((pct) => swingStepHundredths(pct, tool))).toEqual(worth);
  });
});
