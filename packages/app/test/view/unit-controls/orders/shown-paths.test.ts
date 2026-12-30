// @vitest-environment jsdom

import type { OrderPath } from '@open-northland/render';
import { describe, expect, it } from 'vitest';
import { createShownOrderPaths } from '../../../../src/view/unit-controls/orders/shown-paths.js';

const PATHS: readonly OrderPath[] = [];

const key = (type: 'keydown' | 'keyup', name = 'Shift') =>
  window.dispatchEvent(new KeyboardEvent(type, { key: name }));

describe('createShownOrderPaths', () => {
  it('shows the paths while Shift is held, and reads them while it is not', () => {
    let reads = 0;
    const lines = createShownOrderPaths(() => {
      reads++;
      return PATHS;
    });
    expect(lines.shown()).toBeUndefined();
    expect(reads).toBe(1);
    key('keydown', 'Control');
    expect(lines.shown()).toBeUndefined();
    key('keydown');
    key('keyup', 'a');
    expect(lines.shown()).toBe(PATHS);
    key('keyup');
    expect(lines.shown()).toBeUndefined();
    lines.dispose();
  });

  it('hides them when the window loses a held Shift', () => {
    const lines = createShownOrderPaths(() => PATHS);
    key('keydown');
    window.dispatchEvent(new Event('blur'));
    expect(lines.shown()).toBeUndefined();
    lines.dispose();
  });
});
