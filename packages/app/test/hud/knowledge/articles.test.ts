import type { ArticleBlock } from '@open-northland/i18n/knowledge/article';
import { describe, expect, it } from 'vitest';
import { FRANK, knowledgeContent, VIKING } from '../../../../content/test/support/knowledge-content.js';
import { blockShown, fillTokens, tokensOf } from '../../../src/hud/knowledge/articles.js';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { HUMAN_HITPOINTS } from '../../../src/hud/knowledge/combat.js';
import { FACTS, factText } from '../../../src/hud/knowledge/facts/index.js';

describe('the blocks shown', () => {
  const base = createKnowledgeBase(knowledgeContent());

  it('holds a block kept to nations only while one of them is picked', () => {
    const kept: ArticleBlock = { tribes: ['frank'], p: 'x' };
    expect(blockShown(kept, base, FRANK)).toBe(true);
    expect(blockShown(kept, base, VIKING)).toBe(false);
    expect(blockShown({ p: 'x' }, base, VIKING)).toBe(true);
  });

  it('holds a block with a fact only where the game reads it', () => {
    expect(blockShown({ p: 'x', when: 'health.human' }, base, VIKING)).toBe(true);
    expect(blockShown({ p: 'x', when: 'nation.saracen.scoutSight' }, base, VIKING)).toBe(false);
  });
});

describe('tokens', () => {
  const base = createKnowledgeBase(knowledgeContent());

  it('fills a known fact and keeps an unknown name visible', () => {
    const text = '{{health.human}} i {{nope}}';
    expect(tokensOf(text)).toEqual(['health.human', 'nope']);
    expect(fillTokens(text, (name) => factText(name, base))).toBe(`${HUMAN_HITPOINTS} i {{nope}}`);
  });

  it('reads every fact over thin content without throwing', () => {
    for (const name of Object.keys(FACTS)) expect(() => factText(name, base)).not.toThrow();
  });
});
