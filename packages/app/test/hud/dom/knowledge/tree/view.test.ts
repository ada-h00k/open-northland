// @vitest-environment jsdom

import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it, vi } from 'vitest';
import { knowledgeContent } from '../../../../../../content/test/support/knowledge-content.js';
import { createTreeView } from '../../../../../src/hud/dom/knowledge/tree/view.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { goodKey } from '../../../../../src/hud/knowledge/tree-layout.js';

vi.mock('../../../../../src/hud/dom/knowledge/entries/view.js', () => ({
  renderEntry: () => document.createElement('div'),
}));

const context: KnowledgeContext = {
  base: createKnowledgeBase(knowledgeContent()),
  art: {
    goodIcon: () => undefined,
    buildingThumb: () => false,
    animalPicture: () => false,
    motion: null,
  },
  settlement: null,
  tribe: () => 1,
  go: () => undefined,
  onPageLeft: () => undefined,
  leavePage: () => undefined,
};

describe('the tree', () => {
  it('leaves out the card of a good the shown nation may not make', () => {
    const { base } = context;
    const [made, makers] =
      [...base.goodMakers].find(([type]) => base.goodByType.get(type)?.typeId === type) ?? [];
    const good = made === undefined ? undefined : base.goodByType.get(made);
    const maker = base.tribes.find((tribe) => makers?.has(tribe.typeId));
    const other = base.tribes.find((tribe) => makers?.has(tribe.typeId) === false);
    if (good === undefined || maker === undefined || other === undefined) throw new Error('a forbidden good');
    const cardsOf = (tribe: number): (string | undefined)[] => {
      const view = createTreeView({ ...context, tribe: () => tribe }, 'goods', {
        scales: { goods: 100, buildings: 100 },
        onClosePane: () => undefined,
        onScale: () => undefined,
      });
      return [...view.element.querySelectorAll<HTMLElement>('[data-node]')].map((card) => card.dataset.node);
    };
    expect(cardsOf(maker.typeId)).toContain(goodKey(good.id));
    expect(cardsOf(other.typeId)).not.toContain(goodKey(good.id));
  });
});
