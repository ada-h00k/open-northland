import { describe, expect, it } from 'vitest';
import {
  FRANK,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { entryNations, nationHas } from '../../../src/hud/knowledge/nations.js';

describe('nation-only entries', () => {
  it('keeps a refused good, and a vehicle by its good or its yard, to the nations that admit it', () => {
    const base = createKnowledgeBase(nationScopedContent());
    const names = (kind: 'building' | 'good' | 'vehicle', id: string) =>
      entryNations(base, { kind, id })?.map((nation) => nation.typeId) ?? null;
    expect(names('good', 'bread')).toEqual([FRANK]);
    expect(names('vehicle', 'handcart')).toEqual([FRANK]);
    expect(names('building', 'handcart')).toEqual([FRANK]);
    expect(names('good', 'wood')).toBeNull();
    expect(nationHas(base, { kind: 'good', id: 'bread' }, VIKING)).toBe(false);
    expect(nationHas(base, { kind: 'job', id: 'smith' }, VIKING)).toBe(true);
  });

  it('scopes nothing no nation admits', () => {
    const content = nationScopedContent();
    const none = {
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === FRANK ? { ...tribe, permissions: { job: [], house: [], good: [] } } : tribe,
      ),
    };
    expect(entryNations(createKnowledgeBase(none), { kind: 'good', id: 'bread' })).toBeNull();
    expect(entryNations(createKnowledgeBase(knowledgeContent()), { kind: 'good', id: 'wood' })).toEqual([
      expect.objectContaining({ typeId: FRANK }),
    ]);
  });
});
