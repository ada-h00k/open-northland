// @vitest-environment jsdom

import { compareLabels } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it, vi } from 'vitest';
import {
  FRANK,
  HOUSE,
  nationScopedContent,
  VIKING,
} from '../../../../../../content/test/support/knowledge-content.js';
import { nationsBlock } from '../../../../../src/hud/dom/knowledge/nations/comparison.js';
import { towersTable } from '../../../../../src/hud/dom/knowledge/nations/houses.js';
import { renderNation } from '../../../../../src/hud/dom/knowledge/nations/page.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { scopedWorks } from '../../../../../src/hud/knowledge/nations.js';
import { nationContent } from '../../../../support/nation-content.js';
import {
  ARCHERS,
  nationTowersContent,
  TOWER_HITPOINTS,
  TOWER_WOOD,
} from '../../../../support/nation-towers-content.js';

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
  it('put the nation its number beside the Vikings, and say aloud which way it leans', () => {
    const frank = base.tribes.find((tribe) => tribe.typeId === FRANK);
    if (frank === undefined) throw new Error('fixture lacks the nation');
    const [viking, own, ...more] = smithRow(renderNation(context, frank));
    expect(more).toEqual([]);
    expect(viking?.classList.contains('kn-nation-same')).toBe(true);
    expect(own?.textContent).toContain('140%');
    expect(own?.classList.contains('kn-nation-better')).toBe(true);
    expect(own?.querySelector('.on-sr')?.textContent).not.toBe('');
  });

  it('compare the nations in one row, marking only the one off the standard', () => {
    const nations = smithRow(nationsBlock(context));
    expect(nations).toHaveLength(base.tribes.length);
    const marked = nations.filter((cell) => !cell.classList.contains('kn-nation-same'));
    expect(marked.map((cell) => nations.indexOf(cell))).toEqual([
      base.tribes.findIndex((tribe) => tribe.typeId === FRANK),
    ]);
  });

  it('list the houses, trades and vehicles that not every nation has by name', () => {
    const content = nationScopedContent();
    const scoped = createKnowledgeBase({
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === VIKING && tribe.permissions !== undefined
          ? {
              ...tribe,
              permissions: {
                ...tribe.permissions,
                house: tribe.permissions.house.filter((typeId) => typeId !== HOUSE.smithy),
              },
            }
          : tribe,
      ),
    });
    const block = nationsBlock({ ...context, base: scoped });
    const listed = [...block.querySelectorAll<HTMLElement>('.kn-nation-entry th [data-go]')].filter(
      (link) => !link.dataset.go?.startsWith('good:'),
    );
    const names = listed.map((link) => link.textContent ?? '');
    expect(names.length).toBeGreaterThan(2);
    expect(names).toEqual([...names].sort(compareLabels()));
    // By the house and its trade they would stand side by side.
    expect(listed.map((link) => link.dataset.go)).not.toEqual(
      scopedWorks(scoped).map(({ ref }) => `${ref.kind}:${ref.id}`),
    );
  });
});

it('lists the towers each nation raises, with the archers, health and bill of its own look', () => {
  const towers = createKnowledgeBase(nationTowersContent());
  const table = towersTable({ ...context, base: towers });
  const rows = [...(table?.querySelectorAll<HTMLElement>('tr.kn-nation-entry') ?? [])].map((row) => {
    const [archers, , health, cost] = [...row.querySelectorAll('td')].map((cell) => cell.textContent);
    return [
      row.querySelector<HTMLElement>('[data-go]')?.dataset.go,
      archers,
      health,
      cost?.match(/\d+/)?.[0],
    ];
  });
  const text = (value: number): string => `${value}`;
  expect(rows).toEqual([
    [
      'building:tower_00',
      text(ARCHERS.vikingLower),
      text(TOWER_HITPOINTS.vikingLower),
      text(TOWER_WOOD.vikingLower),
    ],
    ['building:tower_01', text(ARCHERS.upper), text(TOWER_HITPOINTS.vikingUpper), expect.any(String)],
    [
      'building:tower',
      text(ARCHERS.frankSingle),
      text(TOWER_HITPOINTS.frankSingle),
      text(TOWER_WOOD.frankSingle),
    ],
  ]);
});
