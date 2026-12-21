import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { FACTS, factText } from '../../../src/hud/knowledge/facts/index.js';
import { NATION_FACTS } from '../../../src/hud/knowledge/facts/nations.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

describe.runIf(hasRealIr())('knowledge facts', () => {
  it('resolves every required fact against the served content', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const required = Object.keys(FACTS).filter((name) => FACTS[name]?.optional !== true);
    expect(required.filter((name) => factText(name, base) === undefined)).toEqual([]);
  });

  it('reads each nation bonus the pinned pack gives, though a pack without the trait may omit it', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    expect(Object.keys(NATION_FACTS).filter((name) => factText(name, base) === undefined)).toEqual([]);
  });
});
