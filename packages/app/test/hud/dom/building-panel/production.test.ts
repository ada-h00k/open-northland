// @vitest-environment jsdom

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createProductionSection } from '../../../../src/hud/dom/building-panel/production.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const WATER = { goodType: 1, goodId: 'water', label: 'Woda', need: 3 };
const HERB = { goodType: 2, goodId: 'herb', label: 'Zioło', need: 1 };

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it('names what the shelf lacks for a cycle in the tooltip of the product and of the ingredient', () => {
  const section = createProductionSection({ icons: () => {} });
  const show = (water: number): (string | undefined)[] => {
    section.update({
      ...warmBuildingModel([]),
      production: {
        kind: 'recipe',
        rows: [
          {
            goodType: 3,
            label: 'Balsam',
            effect: '',
            pct: 0,
            running: false,
            inputs: [
              { ...WATER, have: water },
              { ...HERB, have: 1 },
            ],
          },
        ],
      },
    });
    const line = section.element.querySelector<HTMLElement>('.on-cargo-row');
    const [first] = section.element.querySelectorAll<HTMLElement>('.on-need');
    return [line?.dataset.tip, first?.dataset.tip];
  };
  expect(show(1)).toEqual([
    'Balsam\nWymaga: Woda ×3, Zioło ×1\nDo następnego cyklu brakuje: Woda ×2',
    'Woda: brakuje 2\nJest 1, na cykl 3',
  ]);
  expect(show(3)).toEqual(['Balsam\nWymaga: Woda ×3, Zioło ×1', 'Woda: jest 3, na cykl 3']);
});

it("marks a house's own bonus beside the title and tells it in the tooltip, and marks nothing without one", () => {
  const section = createProductionSection({ icons: () => {} });
  const told = (bonus: { bonus?: string }): string | null => {
    section.update({ ...warmBuildingModel([]), production: { kind: 'recipe', rows: [], ...bonus } });
    const mark = section.element.querySelector<HTMLElement>('.on-section [role="img"]');
    return mark === null || mark.hidden ? null : (mark.dataset.tip ?? '');
  };
  expect(told({ bonus: 'Premia budynku' })).toBe('Premia budynku');
  expect(told({})).toBeNull();
});

it("folds a workshop's long list to the batches in flight, but never a farm's species", () => {
  const section = createProductionSection({ icons: () => {} });
  const rows = [1, 2, 3, 4].map((goodType) => ({
    goodType,
    label: `${goodType}`,
    effect: '',
    pct: 0,
    running: false,
    inputs: [],
  }));
  const shownRows = (herd: { herd?: { held: number; limit: number } }): number => {
    section.update({ ...warmBuildingModel([]), production: { kind: 'recipe', rows, ...herd } });
    return [...section.element.querySelectorAll<HTMLElement>('.on-cargo-row')].filter((row) => !row.hidden)
      .length;
  };
  expect(shownRows({})).toBe(0);
  expect(shownRows({ herd: { held: 4, limit: 22 } })).toBe(rows.length);
});
