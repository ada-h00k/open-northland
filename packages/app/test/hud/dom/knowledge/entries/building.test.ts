// @vitest-environment jsdom

import { FRANK } from '@open-northland/content/catalog/civilizations';
import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { expect, it } from 'vitest';
import { VIKING } from '../../../../../../content/test/support/knowledge-content.js';
import { renderBuilding } from '../../../../../src/hud/dom/knowledge/entries/building.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { nationTowersContent, TOWER, TOWER_HITPOINTS } from '../../../../support/nation-towers-content.js';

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
