import { expect, it } from 'vitest';
import { createWheelSteps } from '../../src/hud/wheel-steps.js';

/** `WheelEvent.deltaMode` of a wheel that counts in lines, as Firefox reports one. */
const LINES = 1;

/** The steps a run of wheel events makes, one event each `everyMs`. */
function stepsOf(deltas: readonly number[], everyMs: number, deltaMode = 0): number[] {
  const steps = createWheelSteps();
  return deltas.map((deltaY, i) => {
    const event = {
      deltaX: 0,
      deltaY,
      deltaMode,
      timeStamp: 1000 + i * everyMs,
      ctrlKey: false,
      metaKey: false,
    };
    return steps(event as WheelEvent) ?? 0;
  });
}
const sum = (steps: readonly number[]): number => steps.reduce((total, step) => total + step, 0);

it.each([
  ['100 px', 100, 0],
  ['120 px', 120, 0],
  ['67 px on a display scaled to 150%', 100 / 1.5, 0],
  ['50 px on a display scaled to 200%', 50, 0],
  ['three lines', 3, LINES],
] as const)('makes one step of each mouse notch of %s, however fast they come', (_notch, delta, mode) => {
  expect(stepsOf(Array(6).fill(-delta), 30, mode)).toEqual(Array(6).fill(1));
  expect(stepsOf([delta], 30, mode)).toEqual([-1]);
});

it('makes one step of each slow notch on macOS, which reports 4 px', () => {
  expect(stepsOf([4, 4, 4], 150)).toEqual([-1, -1, -1]);
});

it('makes one step of a light trackpad swipe and a few of a long one', () => {
  expect(sum(stepsOf(Array(20).fill(-3), 16))).toBe(1);
  expect(sum(stepsOf(Array(50).fill(-4), 16))).toBe(3);
});

it('steps the other way at once when the wheel turns back, and not for a single stray px', () => {
  expect(stepsOf([-100, 100], 30)).toEqual([1, -1]);
  expect(stepsOf([1, -1, 1, -1], 16)).toEqual([0, 0, 0, 0]);
});
