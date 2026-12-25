// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import type { TempleRitesModel } from '../../../../src/hud/details-panel/model/index.js';
import type { BuildingPanelDeps } from '../../../../src/hud/dom/building-panel/actions.js';
import { createGraceSection } from '../../../../src/hud/dom/building-panel/grace.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const TEMPLE = 7;

const rites = (burning: boolean): TempleRitesModel => ({
  good: 'Coin',
  burning,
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
  const building = { setTempleBurning: vi.fn() };
  const section = createGraceSection({
    icons: { fill: vi.fn(), icon: vi.fn(() => null) },
    building,
  } as unknown as Pick<BuildingPanelDeps, 'icons' | 'building'>);
  section.update({ ...warmBuildingModel([]), entityId: TEMPLE, templeRites: model });
  return { section, building, burn: section.element.querySelector<HTMLElement>('[role="switch"]') };
}

describe('building panel grace', () => {
  it('shows the store and turns the burning of this temple off and on', () => {
    const { section, building, burn } = setup(rites(true));
    expect(section.element.textContent).toContain('1240/2500');
    burn?.click();
    expect(building.setTempleBurning).toHaveBeenLastCalledWith(TEMPLE, false);
    section.update({ ...warmBuildingModel([]), entityId: TEMPLE, templeRites: rites(false) });
    burn?.click();
    expect(building.setTempleBurning).toHaveBeenLastCalledWith(TEMPLE, true);
  });

  it('is hidden on a house without rites', () => {
    expect(setup(null).section.element.hidden).toBe(true);
  });
});
