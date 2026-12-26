// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import type { TempleGraceModel } from '../../../../src/hud/details-panel/model/index.js';
import type { BuildingPanelDeps } from '../../../../src/hud/dom/building-panel/actions.js';
import { createGraceSection } from '../../../../src/hud/dom/building-panel/grace.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const GRACE: TempleGraceModel = {
  good: 'Coin',
  grace: 1240,
  rules: {
    goodType: 8,
    gracePerUnit: 50,
    graceMax: 2500,
    divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
    goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
  },
};

function sectionFor(model: TempleGraceModel | null): HTMLElement {
  const section = createGraceSection({
    icons: { fill: vi.fn(), icon: vi.fn(() => null) },
  } as unknown as Pick<BuildingPanelDeps, 'icons'>);
  section.update({ ...warmBuildingModel([]), templeGrace: model });
  return section.element;
}

describe('building panel grace', () => {
  it('shows how full the store is', () => {
    expect(sectionFor(GRACE).textContent).toContain('1240/2500');
  });

  it('is hidden on a house without rites', () => {
    expect(sectionFor(null).hidden).toBe(true);
  });
});
