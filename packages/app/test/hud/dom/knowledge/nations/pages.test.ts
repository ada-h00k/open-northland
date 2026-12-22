// @vitest-environment jsdom

import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it, vi } from 'vitest';
import { FRANK } from '../../../../../../content/test/support/knowledge-content.js';
import { nationsBlock } from '../../../../../src/hud/dom/knowledge/nations/comparison.js';
import { renderNation } from '../../../../../src/hud/dom/knowledge/nations/page.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { nationContent } from '../../../../support/nation-content.js';

vi.mock('@open-northland/world-view/art/tribe-emblems', () => ({
  tribeEmblem: () => document.createElement('span'),
}));

const base = createKnowledgeBase(nationContent());
const context = {
  base,
  art: { goodIcon: () => undefined, buildingThumb: () => false, animalPicture: () => false, motion: null },
  settlement: null,
  tribe: () => FRANK,
} as unknown as KnowledgeContext;

/** The visible cells of the row about the smith's workshop experience, the Franks' own trait. */
function smithRow(root: HTMLElement): readonly HTMLElement[] {
  const link = root.querySelector('.kn-nation-about [data-go="job:smith"]');
  return [...(link?.closest('tr')?.querySelectorAll('td') ?? [])];
}

describe('the nation pages', () => {
  it('put the nation its number beside the standard, and say aloud which way it leans', () => {
    const frank = base.tribes.find((tribe) => tribe.typeId === FRANK);
    if (frank === undefined) throw new Error('fixture lacks the nation');
    const [standard, own] = smithRow(renderNation(context, frank));
    expect(standard?.textContent).toBe('100%');
    expect(own?.textContent).toContain('200%');
    expect(own?.classList.contains('kn-nation-better')).toBe(true);
    expect(own?.querySelector('.on-sr')?.textContent).not.toBe('');
  });

  it('compare the nations in one row, marking only the one off the standard', () => {
    const [standard, ...nations] = smithRow(nationsBlock(context));
    expect(standard?.textContent).toBe('100%');
    expect(nations).toHaveLength(base.tribes.length);
    const marked = nations.filter((cell) => !cell.classList.contains('kn-nation-same'));
    expect(marked.map((cell) => nations.indexOf(cell))).toEqual([
      base.tribes.findIndex((tribe) => tribe.typeId === FRANK),
    ]);
  });
});
