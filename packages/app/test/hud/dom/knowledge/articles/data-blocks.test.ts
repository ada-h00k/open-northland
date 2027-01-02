// @vitest-environment jsdom

import { BURNING_STONE_FIRE } from '@open-northland/content/catalog/ids/economy/goods';
import { ContentSet } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { expect, it } from 'vitest';
import {
  GOOD,
  knowledgeContent,
  SMITH_JOB,
  VIKING,
} from '../../../../../../content/test/support/knowledge-content.js';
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
    [GOOD.candy, { category: 'misc', wears: false, burningShots: BURNING_STONE_FIRE }],
    [GOOD.fruit, { category: 'misc', wears: false, restorePct: { hunger: 50 } }],
  ]);
  const goods = content.goods.map((good) => ({ ...good, equip: equip.get(good.typeId) ?? good.equip }));
  const bag = renderDataBlock(contextOf(ContentSet.parse({ ...content, goods })), 'heroBag');
  expect(goodLinksOf(bag)).toEqual(['good:candy']);
});

it('lists the courses by length, those no longer than their trade alone under one name', () => {
  const TRADE_POINTS = 10;
  const extraPoints = new Map<number, number>([
    [GOOD.flour, 30],
    [GOOD.iron, 10],
    [GOOD.water, 0],
    [GOOD.leather, 10],
    [GOOD.wood, 20],
  ]);
  const row = (target: 'good' | 'job', targetId: number, amount: number) => ({
    requirement: 'train',
    target,
    targetId,
    amount,
    experienceTypes: [6],
  });
  const content = knowledgeContent();
  const tribes = content.tribes.map((tribe) =>
    tribe.typeId === VIKING
      ? {
          ...tribe,
          jobEnables: [...extraPoints.keys()].map((targetId) => ({
            jobType: SMITH_JOB,
            kind: 'good',
            targetId,
          })),
          jobRequirements: [
            row('job', SMITH_JOB, TRADE_POINTS),
            ...[...extraPoints].map(([good, points]) => row('good', good, points)),
          ],
        }
      : tribe,
  );
  const table = renderDataBlock(contextOf(ContentSet.parse({ ...content, tribes })), 'courses');
  const rows = [...table.querySelectorAll('tbody tr')];
  expect(rows.map((line) => goodLinksOf(line))).toEqual([
    [],
    ['good:iron', 'good:leather'],
    ['good:wood'],
    ['good:flour'],
  ]);
  expect(rows[0]?.textContent).toContain(messages().knowledge.mechanics.courseBasic);
});
