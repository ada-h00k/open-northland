// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchTabSize } from '../../../src/hud/statistics/tab-size.js';

let resized: () => void = () => undefined;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe(): void {}
      disconnect(): void {}
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('fits a shown tab at every size and a hidden one once, when the size settles', () => {
  const root = document.createElement('div');
  const fit = vi.fn();
  const end = watchTabSize(root, root, fit);
  resized();
  resized();
  expect(fit).toHaveBeenCalledTimes(2);

  root.hidden = true;
  for (let step = 0; step < 5; step++) {
    resized();
    vi.advanceTimersByTime(20);
  }
  expect(fit).toHaveBeenCalledTimes(2);
  vi.runAllTimers();
  expect(fit).toHaveBeenCalledTimes(3);

  resized();
  end();
  vi.runAllTimers();
  expect(fit).toHaveBeenCalledTimes(3);
});
