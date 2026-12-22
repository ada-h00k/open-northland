// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGoodLine, type GoodNeedModel } from '../../../../src/hud/dom/building-panel/good-line.js';

const NEEDS = 'on-cargo-row__needs';
const STACKED = `${NEEDS}--stacked`;
const CLIPPED = `${NEEDS}--clipped`;
/** A recipe with four inputs, as the mint's Wanderer's Amulet takes. */
const INPUTS = 4;
/** The second line a wrapped chip drops to. */
const WRAPPED_TOP_PX = 25;

/** How many chips the fake layout fits on the first line, with figures beside and under the icons. */
let room = { beside: INPUTS, under: INPUTS };

function need(index: number): GoodNeedModel {
  return { goodId: `good${index}`, text: '0/1', short: index === 0, tooltip: '' };
}

function needsOf(fit: { beside: number; under: number }): HTMLElement {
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
      const fits = list.classList.contains(STACKED) ? room.under : room.beside;
      return [...list.children].indexOf(this) < fits ? 0 : WRAPPED_TOP_PX;
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('puts the figures beside the icons when they fit, else under them, else hides the list', () => {
    const roomy = needsOf({ beside: INPUTS, under: INPUTS });
    expect([roomy.classList.contains(STACKED), roomy.classList.contains(CLIPPED)]).toEqual([false, false]);
    const narrow = needsOf({ beside: INPUTS - 1, under: INPUTS });
    expect([narrow.classList.contains(STACKED), narrow.classList.contains(CLIPPED)]).toEqual([true, false]);
    const cramped = needsOf({ beside: 1, under: INPUTS - 1 });
    expect(cramped.classList.contains(CLIPPED)).toBe(true);
  });
});
