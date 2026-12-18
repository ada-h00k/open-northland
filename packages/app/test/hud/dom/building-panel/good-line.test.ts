// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGoodLine, type GoodNeedModel } from '../../../../src/hud/dom/building-panel/good-line.js';

const NEEDS = 'on-cargo-row__needs';
const ICONS = `${NEEDS}--icons`;
const CLIPPED = `${NEEDS}--clipped`;
/** A recipe with four inputs, as the mint's Wanderer's Amulet takes. */
const INPUTS = 4;
/** The second line a wrapped chip drops to. */
const WRAPPED_TOP_PX = 25;

/** How many chips the fake layout fits on the first line, with figures and as icons alone. */
let room = { figures: INPUTS, icons: INPUTS };

function need(index: number): GoodNeedModel {
  return { goodId: `good${index}`, text: '0/1', short: index === 0, tooltip: '' };
}

function needsOf(fit: { figures: number; icons: number }): HTMLElement {
  room = fit;
  const line = createGoodLine(() => {});
  line.update({
    goodId: 'amulet',
    label: 'Amulet',
    value: '0%',
    fill: '0%',
    tooltip: '',
    needs: Array.from({ length: INPUTS }, (_, index) => need(index)),
  });
  const needs = line.element.querySelector<HTMLElement>(`.${NEEDS}`);
  if (needs === null) throw new Error('no ingredient list');
  return needs;
}

describe('a product line with its ingredients', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      const list = this.parentElement;
      if (list === null || !this.classList.contains('on-need')) return 0;
      const fits = list.classList.contains(ICONS) ? room.icons : room.figures;
      return [...list.children].indexOf(this) < fits ? 0 : WRAPPED_TOP_PX;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the figures when they fit, icons alone when only those fit, and nothing when neither does', () => {
    const roomy = needsOf({ figures: INPUTS, icons: INPUTS });
    expect([roomy.classList.contains(ICONS), roomy.classList.contains(CLIPPED)]).toEqual([false, false]);
    const narrow = needsOf({ figures: INPUTS - 1, icons: INPUTS });
    expect([narrow.classList.contains(ICONS), narrow.classList.contains(CLIPPED)]).toEqual([true, false]);
    const cramped = needsOf({ figures: 1, icons: INPUTS - 1 });
    expect(cramped.classList.contains(CLIPPED)).toBe(true);
  });
});
