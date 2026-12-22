import { VIKING } from '@open-northland/content/catalog/buildings';
import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { nationDifferences, verdictOf } from '../../../src/hud/knowledge/nation-differences/index.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

const BARE_ID = /^\d+$/;

describe.runIf(hasRealIr())('the nations of the served content', () => {
  it('each differ from the standard, in rows that name everything they are about', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const rows = nationDifferences(base);
    for (const { typeId, name } of base.tribes) {
      expect(
        rows.some((row) => verdictOf(row, typeId) !== 'same'),
        name,
      ).toBe(true);
    }
    // The Vikings are what the others are measured by: their column holds gains alone.
    expect(rows.filter((row) => verdictOf(row, VIKING) === 'worse').map((row) => row.label)).toEqual([]);
    const names = rows.flatMap((row) => [row.holder, ...row.subjects].flatMap((it) => it?.text ?? []));
    expect(names.filter((name) => BARE_ID.test(name))).toEqual([]);
  });
});
