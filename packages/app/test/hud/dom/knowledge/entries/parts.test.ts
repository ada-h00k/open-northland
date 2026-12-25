// @vitest-environment jsdom

import type { KnowledgeContext, KnowledgeMotion } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it, vi } from 'vitest';
import {
  FRANK,
  HOUSE,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../../../content/test/support/knowledge-content.js';
import { articleLinks, filmBlock } from '../../../../../src/hud/dom/knowledge/entries/parts.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';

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

describe('filmBlock', () => {
  const clip = { kind: 'job', jobType: 1, tribe: 1, action: 'walk' } as const;
  const leaving: (() => void)[] = [];
  const stop = vi.fn();
  const withMotion = (motion: KnowledgeMotion): KnowledgeContext =>
    ({
      ...context,
      art: { ...context.art, motion },
      onPageLeft: (release: () => void) => leaving.push(release),
    }) as KnowledgeContext;

  it('hands each playing film to the page, and makes no block when none plays', () => {
    const played = filmBlock(withMotion({ play: () => stop }), [{ clip }, { clip }]);
    expect(played?.node.querySelectorAll('.kn-motion__clip')).toHaveLength(2);
    for (const release of leaving) release();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(filmBlock(withMotion({ play: () => null }), [{ clip }])).toBeNull();
  });
});

describe('articleLinks', () => {
  it('offers the tree only while the shown nation has the entry in it', () => {
    const content = nationScopedContent();
    const tribes = content.tribes.map((tribe) =>
      tribe.typeId === VIKING && tribe.permissions !== undefined
        ? {
            ...tribe,
            permissions: {
              ...tribe.permissions,
              house: tribe.permissions.house.filter((type) => type !== HOUSE.smithy),
            },
          }
        : tribe,
    );
    const base = createKnowledgeBase({ ...content, tribes });
    const offered = (tribe: number, ref: Parameters<typeof articleLinks>[1]) =>
      articleLinks({ ...context, base, tribe: () => tribe }, ref, []) !== null;
    for (const ref of [
      { kind: 'building', id: 'work_smithy_00' },
      { kind: 'good', id: 'bread' },
    ] as const) {
      expect([offered(FRANK, ref), offered(VIKING, ref)]).toEqual([true, false]);
    }
  });
});
