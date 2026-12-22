import { describe, expect, it } from 'vitest';
import { FRANK, nationScopedContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { recipeDifferences } from '../../../../src/hud/knowledge/nation-differences/recipes.js';

const PROVISIONS = 167;

describe('the recipes of the nations', () => {
  it('names the part each nation forms a carried good from, the one it can make', () => {
    const content = nationScopedContent();
    const [wood] = content.goods.filter((good) => good.id === 'wood');
    if (wood === undefined) throw new Error('fixture lacks the wood');
    const formed = {
      ...content,
      goods: [
        ...content.goods,
        {
          ...wood,
          typeId: PROVISIONS,
          id: 'provisions',
          equip: {
            category: 'misc' as const,
            wears: false,
            formedFrom: [
              ['wheat', 'bread'],
              ['wheat', 'wood'],
            ] as [string, string][],
          },
        },
      ],
    };
    const base = createKnowledgeBase(formed);
    const [row, ...others] = recipeDifferences(base);
    expect(others).toEqual([]);
    expect(row?.values.get(VIKING)?.amount).toBe(base.goodById.get('wood')?.typeId);
    expect(row?.values.get(FRANK)?.amount).toBe(base.goodById.get('bread')?.typeId);
  });
});
