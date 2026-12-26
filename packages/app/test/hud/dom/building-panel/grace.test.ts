// @vitest-environment jsdom

import { formatMessage, messages } from '@open-northland/i18n';
import { describe, expect, it, vi } from 'vitest';
import type { TempleRitesModel } from '../../../../src/hud/details-panel/model/index.js';
import type { BuildingPanelDeps } from '../../../../src/hud/dom/building-panel/actions.js';
import { createGraceSection } from '../../../../src/hud/dom/building-panel/grace.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const RITES: TempleRitesModel = {
  good: 'Coin',
  priests: 3,
  gatherers: 2,
  grace: 1240,
  rites: [],
  rules: {
    goodType: 8,
    gracePerUnit: 50,
    graceMax: 2500,
    divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
    goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
  },
};

function sectionFor(model: TempleRitesModel | null): HTMLElement {
  const section = createGraceSection({
    icons: { fill: vi.fn(), icon: vi.fn(() => null) },
  } as unknown as Pick<BuildingPanelDeps, 'icons'>);
  section.update({ ...warmBuildingModel([]), templeRites: model });
  return section.element;
}

describe('building panel grace', () => {
  it('shows the store and how many of the priests gather it', () => {
    const text = sectionFor(RITES).textContent;
    expect(text).toContain('1240/2500');
    expect(text).toContain(
      formatMessage(messages().hud.buildingPanel.rites.gatherers, { gatherers: 2, priests: 3 }),
    );
  });

  it('is hidden on a house without rites', () => {
    expect(sectionFor(null).hidden).toBe(true);
  });
});
