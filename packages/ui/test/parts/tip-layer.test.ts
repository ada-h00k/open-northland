// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { setReadout, setTip } from '../../src/parts/dom.js';
import { attachTipLayer, TIP_DELAY_MS } from '../../src/parts/tip-layer.js';

describe('tip layer', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  /** A surface holding one node, and the text its chip shows, null while it shows none. */
  function hovered(prepare: (node: HTMLElement) => void) {
    vi.useFakeTimers();
    const surface = document.createElement('div');
    const node = document.createElement('span');
    // jsdom lays nothing out and lacks the check.
    node.checkVisibility = () => true;
    prepare(node);
    surface.append(node);
    document.body.append(surface);
    const chip = { text: null as string | null, headed: false };
    attachTipLayer(surface, {
      show: (_x, _y, text, headed = false) => Object.assign(chip, { text, headed }),
      hide: () => Object.assign(chip, { text: null }),
    });
    node.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    return { node, chip };
  }

  it('shows a control’s tip after the delay and takes it away on a press', () => {
    const { node, chip } = hovered((control) => setTip(control, 'Close'));
    expect(chip.text).toBeNull();
    vi.advanceTimersByTime(TIP_DELAY_MS);
    expect(chip).toEqual({ text: 'Close', headed: false });
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(chip.text).toBeNull();
  });

  it('shows a readout’s tip under its heading at once and keeps it through a press', () => {
    const { node, chip } = hovered((mark) => setReadout(mark, 'Stunned', ['Cannot move or fight.']));
    expect(chip).toEqual({ text: 'Stunned\nCannot move or fight.', headed: true });
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(chip.text).not.toBeNull();
  });
});
