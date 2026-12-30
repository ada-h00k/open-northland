// @vitest-environment jsdom

import { FRANK } from '@open-northland/content/catalog/civilizations';
import { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { expect, it } from 'vitest';
import { HOUSE, VIKING } from '../../../../../../content/test/support/knowledge-content.js';
import { renderBuilding } from '../../../../../src/hud/dom/knowledge/entries/building.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { nationContent } from '../../../../support/nation-content.js';
import { nationTowersContent, TOWER, TOWER_HITPOINTS } from '../../../../support/nation-towers-content.js';

it("states a house's own bonus under what it makes, and nothing for a house with none", () => {
  const content = nationContent();
  const page = (tenths: number | undefined): string => {
    const base = createKnowledgeBase(
      ContentSet.parse({
        ...content,
        buildings: content.buildings.map((house) =>
          house.typeId === HOUSE.mill && tenths !== undefined
            ? { ...house, productionBonus: { tenths } }
            : house,
        ),
      }),
    );
    const mill = base.buildingByType.get(HOUSE.mill);
    if (mill === undefined) throw new Error('fixture lacks the mill');
    const context = {
      base,
      art: {
        goodIcon: () => undefined,
        buildingThumb: () => false,
        animalPicture: () => false,
        motion: null,
      },
      settlement: null,
      tribe: () => FRANK,
    } as unknown as KnowledgeContext;
    return renderBuilding(context, mill).textContent ?? '';
  };
  const told = formatMessage(messages().hud.buildingPanel.houseBonus, { units: '0,5' });
  expect(page(5)).toContain(told);
  expect(page(undefined)).not.toContain(told);
});

it("tells a nation of another's own tower as its builder has it, and leaves the levels it lacks off its own", () => {
  const base = createKnowledgeBase(nationTowersContent());
  const contextFor = (tribe: number): KnowledgeContext =>
    ({
      base,
      art: {
        goodIcon: () => undefined,
        buildingThumb: () => false,
        animalPicture: () => false,
        motion: null,
      },
      settlement: { tribe, status: () => ({ kind: 'available' }) },
      tribe: () => tribe,
    }) as unknown as KnowledgeContext;
  const page = (type: number, tribe: number): HTMLElement => {
    const house = base.buildingByType.get(type);
    if (house === undefined) throw new Error('fixture lacks the tower');
    return renderBuilding(contextFor(tribe), house);
  };
  const levels = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLElement>('.kn-level')].map((level) => level.dataset.go);
  const available = messages().knowledge.entry.status.available;

  const own = page(TOWER.lower, VIKING);
  expect(levels(own)).toEqual(['building:tower_00', 'building:tower_01']);
  expect(own.textContent).toContain(available);

  const foreign = page(TOWER.lower, FRANK);
  expect(levels(foreign)).toEqual(['building:tower_00']);
  expect(foreign.textContent).toContain(`${TOWER_HITPOINTS.vikingLower}`);
  expect(foreign.textContent).not.toContain(available);
});
