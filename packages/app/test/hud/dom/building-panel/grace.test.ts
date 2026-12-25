// @vitest-environment jsdom

import { messages } from '@open-northland/i18n';
import type { components } from '@open-northland/sim';
import { describe, expect, it, vi } from 'vitest';
import type { TempleRitesModel } from '../../../../src/hud/details-panel/model/index.js';
import type { BuildingPanelDeps } from '../../../../src/hud/dom/building-panel/actions.js';
import { createGraceSection } from '../../../../src/hud/dom/building-panel/grace.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const TEMPLE = 7;

const rites = (duty: components.PriestDuty): TempleRitesModel => ({
  good: 'Coin',
  duty,
  grace: 1240,
  rites: [],
  rules: {
    goodType: 8,
    gracePerUnit: 50,
    graceMax: 2500,
    divineCare: { seconds: 120, leftPct: 10, graceAtTen: 70 },
    goldenAge: { seconds: 240, bonusTenths: 5, graceAtTen: 95 },
  },
});

function setup(model: TempleRitesModel | null) {
  const building = { setPriestDuty: vi.fn() };
  const section = createGraceSection({
    icons: { fill: vi.fn(), icon: vi.fn(() => null) },
    building,
  } as unknown as Pick<BuildingPanelDeps, 'icons' | 'building'>);
  section.update({ ...warmBuildingModel([]), entityId: TEMPLE, templeRites: model });
  const labelled = (duty: components.PriestDuty): HTMLButtonElement | undefined =>
    [...section.element.querySelectorAll('button')].find(
      (option) => option.textContent === messages().hud.buildingPanel.rites.duties[duty].label,
    );
  return { section, building, labelled };
}

describe('building panel grace', () => {
  it('shows the store and sets what the priests of this temple do', () => {
    const { section, building, labelled } = setup(rites('both'));
    expect(section.element.textContent).toContain('1240/2500');
    expect(labelled('both')?.getAttribute('aria-pressed')).toBe('true');
    labelled('both')?.click();
    expect(building.setPriestDuty).not.toHaveBeenCalled();
    labelled('grace')?.click();
    expect(building.setPriestDuty).toHaveBeenLastCalledWith(TEMPLE, 'grace');
  });

  it('is hidden on a house without rites', () => {
    expect(setup(null).section.element.hidden).toBe(true);
  });
});
