// @vitest-environment jsdom

import { FRANK } from '@open-northland/content/catalog/civilizations';
import { ContentSet } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { expect, it } from 'vitest';
import { HOUSE } from '../../../../../../content/test/support/knowledge-content.js';
import { renderBuilding } from '../../../../../src/hud/dom/knowledge/entries/building.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { nationContent } from '../../../../support/nation-content.js';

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
