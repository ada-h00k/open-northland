// @vitest-environment jsdom

import { expect, it, vi } from 'vitest';
import type { BuildingPanelModel, UpgradeLevelModel } from '../../../../src/hud/details-panel/model/index.js';
import { createUpgradeLevels } from '../../../../src/hud/dom/building-panel/upgrade-levels.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';

const BUILDING = 7;
const tier = (typeId: number, level: number, control: true | string = true): UpgradeLevelModel => ({
  typeId,
  level,
  control,
  cost: [],
  bonus: '',
});

function modelWith(next: UpgradeLevelModel, further: readonly UpgradeLevelModel[]): BuildingPanelModel {
  const warm = warmBuildingModel([]);
  if (warm.orders === null) throw new Error('warm model has orders');
  return { ...warm, entityId: BUILDING, orders: { ...warm.orders, upgrade: { ...next, further } } };
}

function setup(model: BuildingPanelModel) {
  const upgrade = vi.fn();
  let current = model;
  let spot: { x: number; y: number } | null = null;
  const plane = document.createElement('div');
  const tooltip = { show: vi.fn(), hide: vi.fn() };
  const levels = createUpgradeLevels(
    { building: { upgrade }, plane, tooltip, buildingSpot: () => spot },
    () => current,
  );
  const slot = levels.slot(document.createElement('button'));
  const rail = slot.querySelector<HTMLElement>('.on-levels');
  const chips = (): HTMLButtonElement[] => [
    ...(rail?.querySelectorAll<HTMLButtonElement>('.on-levels__chip') ?? []),
  ];
  const stand = (at: { x: number; y: number } | null): void => {
    spot = at;
    levels.refresh();
  };
  const update = (next: BuildingPanelModel): void => {
    current = next;
    levels.update(next);
  };
  update(model);
  const isOpen = (): boolean => slot.classList.contains('on-order-slot--open');
  const isOnMap = (): boolean => rail !== null && plane.contains(rail);
  return { upgrade, levels, rail, chips, isOpen, isOnMap, stand, update };
}

it('raises the building straight to the pressed level, and a refused level sends nothing', () => {
  const { upgrade, rail, chips } = setup(modelWith(tier(3, 2), [tier(4, 3), tier(5, 4, 'Wymaga kowala')]));
  expect(rail?.hidden).toBe(false);
  expect(chips().map((chip) => chip.textContent)).toEqual(['2', '3', '4']);
  chips()[1]?.click();
  chips()[2]?.click();
  expect(upgrade.mock.calls).toEqual([[BUILDING, 4]]);
});

it("tells a level's own bonus under its bill", () => {
  const cost = [{ goodType: 1, label: 'Dachówka', amount: 2 }];
  const { chips } = setup(modelWith(tier(3, 2), [{ ...tier(4, 3), cost, bonus: 'Premia budynku' }]));
  expect(chips()[1]?.dataset.tip).toBe('Rozbuduj do poziomu 3 · 2 Dachówka\nPremia budynku');
});

it('holds the rail open by key with two levels to pick, until a pick, a second press or another building', () => {
  const several = modelWith(tier(3, 2), [tier(4, 3)]);
  const { levels, chips, isOpen, update } = setup(several);
  expect(levels.toggle()).toBe(true);
  expect(isOpen()).toBe(true);
  expect(levels.toggle()).toBe(true);
  expect(isOpen()).toBe(false);
  expect(levels.close()).toBe(false);
  levels.toggle();
  chips()[1]?.click();
  expect(isOpen()).toBe(false);
  levels.toggle();
  update({ ...several, entityId: BUILDING + 1 });
  expect(isOpen()).toBe(false);
});

it('stands the held rail on the building while it is on the screen, and over the tile while it is not', () => {
  const { upgrade, levels, chips, isOpen, isOnMap, stand } = setup(modelWith(tier(3, 2), [tier(4, 3)]));
  stand({ x: 200, y: 100 });
  expect(isOnMap()).toBe(false);
  levels.toggle();
  expect([isOnMap(), isOpen()]).toEqual([true, false]);
  stand(null);
  expect([isOnMap(), isOpen()]).toEqual([false, true]);
  stand({ x: 200, y: 100 });
  chips()[1]?.click();
  expect(upgrade.mock.calls).toEqual([[BUILDING, 4]]);
  expect([isOnMap(), isOpen()]).toEqual([false, false]);
});

it('leaves the key to raise the building at once when only one level can be picked', () => {
  const { levels, isOpen } = setup(modelWith(tier(3, 2), [tier(4, 3, 'Wymaga kowala')]));
  expect(levels.toggle()).toBe(false);
  expect(isOpen()).toBe(false);
});
