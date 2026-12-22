import { describe, expect, it } from 'vitest';
import {
  FRANK,
  knowledgeContent,
  nationScopedContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { entrySearchItems, searchItems } from '../../../src/hud/knowledge/search.js';

const items = [
  { name: 'Żelazo', target: 1 },
  { name: 'Długi Miecz', target: 2 },
  { name: 'Krótki Miecz', target: 3 },
];

describe('knowledge search', () => {
  it('finds a name typed without its diacritics', () => {
    expect(searchItems(items, 'zelaz').map((i) => i.target)).toEqual([1]);
  });

  it('asks for every word, in any order', () => {
    expect(searchItems(items, 'miecz dlug').map((i) => i.target)).toEqual([2]);
    expect(searchItems(items, 'miecz').map((i) => i.target)).toEqual([2, 3]);
  });

  it('reaches goods, buildings, jobs, animals and nations', () => {
    const base = createKnowledgeBase(knowledgeContent());
    const groups = new Set(entrySearchItems(base, FRANK).map((i) => i.target.group));
    expect(groups).toEqual(new Set(['goods', 'buildings', 'jobs', 'animals', 'nations']));
  });

  it('finds a nation-only entry only while a nation that may have it is picked', () => {
    const base = createKnowledgeBase(nationScopedContent());
    const name = base.goodById.get('handcart')?.name ?? '';
    const found = (tribe: number) =>
      searchItems(entrySearchItems(base, tribe), name).map((i) => i.target.entry.kind);
    expect(found(VIKING)).toEqual([]);
    expect(found(FRANK)).toEqual(['good', 'building']);
  });
});
