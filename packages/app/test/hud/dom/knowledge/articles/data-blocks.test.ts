// @vitest-environment jsdom

import { ContentSet } from '@open-northland/data';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { expect, it } from 'vitest';
import { GOOD, knowledgeContent, VIKING } from '../../../../../../content/test/support/knowledge-content.js';
import { renderDataBlock } from '../../../../../src/hud/dom/knowledge/articles/data-blocks.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';

const contextOf = (content: ContentSet): KnowledgeContext =>
  ({
    base: createKnowledgeBase(content),
    art: { goodIcon: () => undefined, motion: null },
    tribe: () => VIKING,
  }) as unknown as KnowledgeContext;

const goodLinksOf = (host: Element): (string | undefined)[] =>
  [...host.querySelectorAll<HTMLElement>('[data-go]')].map((link) => link.dataset.go);

it("lists in a hero's bag every good with an effect that works on him", () => {
  const content = knowledgeContent();
  const equip = new Map<number, object>([
    [GOOD.candy, { category: 'misc', wears: false, burningShots: true }],
    [GOOD.fruit, { category: 'misc', wears: false, restorePct: { hunger: 50 } }],
  ]);
  const goods = content.goods.map((good) => ({ ...good, equip: equip.get(good.typeId) ?? good.equip }));
  const bag = renderDataBlock(contextOf(ContentSet.parse({ ...content, goods })), 'heroBag');
  expect(goodLinksOf(bag)).toEqual(['good:candy']);
});
