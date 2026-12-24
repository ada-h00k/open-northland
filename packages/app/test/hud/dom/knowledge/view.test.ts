// @vitest-environment jsdom

import type {
  KnowledgeArt,
  KnowledgeContext,
  KnowledgeView,
} from '@open-northland/world-view/knowledge/context';
import type { EntryRef, KnowledgeSettlement } from '@open-northland/world-view/knowledge/model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  knowledgeContent,
  nationScopedContent,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeView } from '../../../../src/hud/dom/knowledge/view.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';

/** What the stub entries still hold, by the page that took it. */
const held = vi.hoisted(() => new Set<string>());
let plays = 0;

const page = (className: string, text: string): HTMLElement => {
  const node = document.createElement('div');
  node.className = className;
  node.textContent = text;
  return node;
};

vi.mock('../../../../src/hud/dom/knowledge/entries/view.js', () => ({
  renderEntry: (context: KnowledgeContext, ref: EntryRef) => {
    const entry = page('stub-entry', `${ref.kind}:${ref.id}`);
    held.add(ref.id);
    context.onPageLeft(() => held.delete(ref.id));
    const link = (go: string): HTMLButtonElement => {
      const node = document.createElement('button');
      node.dataset.go = go;
      return node;
    };
    entry.append(link('good:iron'), link('building:handcart'), link('job:carrier'), link('article:fog'));
    return entry;
  },
}));
vi.mock('../../../../src/hud/dom/knowledge/entries/encyclopedia.js', () => ({
  ENCYCLOPEDIA_LIST_SCROLL: 'enc-list',
  firstEntry: (): EntryRef => ({ kind: 'good', id: 'wood' }),
  renderEncyclopedia: (
    context: KnowledgeContext,
    ref: EntryRef | null,
    onCategory: (first: EntryRef) => void,
  ) => {
    const encyclopedia = page('stub-encyclopedia', ref === null ? '' : `${ref.kind}:${ref.id}`);
    held.add('encyclopedia');
    plays += 1;
    context.onPageLeft(() => held.delete('encyclopedia'));
    const category = document.createElement('button');
    category.className = 'stub-category';
    category.addEventListener('click', () => onCategory({ kind: 'job', id: 'carrier' }));
    const link = document.createElement('button');
    link.className = 'stub-link';
    link.dataset.go = 'good:iron';
    encyclopedia.append(category, link);
    return encyclopedia;
  },
}));
vi.mock('../../../../src/hud/dom/knowledge/articles/view.js', () => ({
  CALCULATOR_ARTICLE: 'damage',
  articleGroups: () => [
    {
      group: 'World',
      items: [{ id: 'fog', name: 'Fog of war', blocks: [{ h: 'Sight' }, { p: 'text' }] }],
    },
  ],
  renderArticle: (_context: unknown, id: string, focus: { calculator?: string }) =>
    page('stub-article', `${id}:${focus.calculator ?? ''}`),
}));

const art: KnowledgeArt = {
  goodIcon: () => undefined,
  buildingThumb: () => false,
  animalPicture: () => false,
  motion: null,
};

describe('the Knowledge view', () => {
  let view: KnowledgeView;

  function mount(settlement: KnowledgeSettlement | null = null, content = knowledgeContent()): KnowledgeView {
    view = createKnowledgeView({ base: createKnowledgeBase(content), art, settlement });
    document.body.append(view.element);
    view.open();
    return view;
  }
  const find = (selector: string): HTMLElement => {
    const node = view.element.querySelector<HTMLElement>(selector);
    if (node === null) throw new Error(`no ${selector}`);
    return node;
  };
  const click = (selector: string): void => find(selector).click();
  const back = (): void => click('.kn-back');
  const paneText = (): string | null =>
    view.element.querySelector('.kn-pane:not([hidden]) .stub-entry')?.firstChild?.textContent ?? null;
  const pinned = (): string[] =>
    [...view.element.querySelectorAll<HTMLElement>('.kn-card.is-pinned')].map((c) => c.dataset.node ?? '');
  const selectedTab = (): string | undefined => find('.on-tab[aria-selected="true"]').dataset.tab;
  const card = (key: string): string => `.kn-card[data-node="${key}"]`;

  beforeEach(() => {
    document.body.replaceChildren();
    held.clear();
  });
  afterEach(() => view.dispose());

  it('frees a page when another replaces it, and only then', () => {
    mount();
    click('[data-tab="encyclopedia"]');
    expect([...held]).toEqual(['encyclopedia']);
    click('[data-tab="mechanics"]');
    expect([...held]).toEqual([]);
  });

  it('frees the page on a close and draws it anew on the next open', () => {
    mount();
    click('[data-tab="encyclopedia"]');
    const before = plays;
    view.close();
    expect([...held]).toEqual([]);
    view.open();
    expect([...held]).toEqual(['encyclopedia']);
    expect(plays).toBe(before + 1);
  });

  it('leaves nothing of its own on the page after dispose', () => {
    mount();
    view.dispose();
    view.element.remove();
    expect([...document.body.children]).toEqual([]);
  });

  it('steps back through every move it made, tab by tab', () => {
    mount();
    expect((find('.kn-back') as HTMLButtonElement).disabled).toBe(true);
    click('[data-tab="encyclopedia"]');
    click('[data-tab="mechanics"]');
    back();
    expect(selectedTab()).toBe('encyclopedia');
    back();
    expect(selectedTab()).toBe('goods');
    expect((find('.kn-back') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a second card moves the pin, and each pin is a step back', () => {
    mount();
    click(card('good:wood'));
    click(card('good:iron'));
    expect(pinned()).toEqual(['good:iron']);
    back();
    expect(pinned()).toEqual(['good:wood']);
    expect(paneText()).toBe('good:wood');
    back();
    expect(pinned()).toEqual([]);
    expect(paneText()).toBeNull();
  });

  it("a good link in the pane moves the pin; a building link crosses to that card's tree", () => {
    // The Franks, whom the fixture allows every house.
    mount({ tribe: 2, status: () => ({ kind: 'available' }) });
    click(card('good:wood'));
    click('.kn-pane [data-go="good:iron"]');
    expect(pinned()).toEqual(['good:iron']);
    expect(selectedTab()).toBe('goods');
    click('.kn-pane [data-go="building:handcart"]');
    expect(selectedTab()).toBe('buildings');
    expect(pinned()).toEqual(['building:handcart']);
    back();
    expect(selectedTab()).toBe('goods');
    expect(pinned()).toEqual(['good:iron']);
  });

  it('the close button and Esc drop the pin and its pane, and the back button brings them back', () => {
    mount();
    click(card('good:wood'));
    click('.kn-pane__close');
    expect(pinned()).toEqual([]);
    back();
    expect(paneText()).toBe('good:wood');
    expect(view.escape()).toBe(true);
    expect(paneText()).toBeNull();
    expect(view.escape()).toBe(false);
  });

  it('Esc pressed inside the view is taken by the view while it has something to drop', () => {
    mount();
    click(card('good:wood'));
    const outside = vi.fn();
    document.body.addEventListener('keydown', outside);
    const press = (): void => {
      find('.kn-card').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    };
    press();
    expect(outside).not.toHaveBeenCalled();
    press();
    expect(outside).toHaveBeenCalledOnce();
    document.body.removeEventListener('keydown', outside);
  });

  it('hears Esc in the search box after the game window lifts the bar out of the view', () => {
    mount();
    click(card('good:wood'));
    document.body.append(view.head);
    const search = view.head.querySelector('.kn-search input') as HTMLInputElement;
    search.focus();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(pinned()).toEqual([]);
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.activeElement).not.toBe(search);
    view.head.remove();
  });

  it('opens a target as a step, and keeps its place when reopened without one', () => {
    mount();
    view.open({ entry: { kind: 'building', id: 'work_smithy_00' } });
    expect(selectedTab()).toBe('encyclopedia');
    expect(find('.stub-encyclopedia').textContent).toBe('building:work_smithy_00');
    view.open();
    expect(selectedTab()).toBe('encyclopedia');
    back();
    expect(selectedTab()).toBe('goods');
    view.open({ calculator: 'wooden_spear' });
    expect(find('.stub-article').textContent).toBe('damage:wooden_spear');
  });

  it('turns an entry the picked nation may not have to its first row, though a link opens it', () => {
    mount(null, nationScopedContent());
    const nation = (index: number): void =>
      view.element.querySelectorAll<HTMLElement>('.kn-tribes__item')[index]?.click();
    view.open({ entry: { kind: 'good', id: 'bread' } });
    expect(find('.stub-encyclopedia').textContent).toBe('good:bread');
    nation(1);
    expect(find('.stub-encyclopedia').textContent).toBe('good:bread');
    nation(0);
    expect(find('.stub-encyclopedia').textContent).toBe('good:wood');
  });

  it('picks the nation whose page a link is followed from, and redraws nothing for its own emblem', () => {
    mount(null, nationScopedContent());
    const emblems = view.element.querySelectorAll<HTMLElement>('.kn-tribes__item');
    view.open({ entry: { kind: 'tribe', id: '2' } });
    const open = find('.stub-encyclopedia');
    emblems[1]?.click();
    expect(find('.stub-encyclopedia')).toBe(open);
    click('.stub-link');
    expect(find('.stub-encyclopedia').textContent).toBe('good:iron');
    expect(emblems[1]?.getAttribute('aria-pressed')).toBe('true');
  });

  it("turns an open nation's page to the emblem clicked, and leaves the picked nation to a link", () => {
    mount({ tribe: 1, status: () => ({ kind: 'available' }) }, nationScopedContent());
    const emblems = view.element.querySelectorAll<HTMLElement>('.kn-tribes__item');
    const pressed = () => [...emblems].map((item) => item.getAttribute('aria-pressed') === 'true');
    view.open({ entry: { kind: 'tribe', id: '2' } });
    expect(pressed()).toEqual([false, true]);
    back();
    expect(pressed()).toEqual([true, false]);
    view.open({ entry: { kind: 'tribe', id: '1' } });
    emblems[1]?.click();
    expect(find('.stub-encyclopedia').textContent).toBe('tribe:2');
    expect(pressed()).toEqual([false, true]);
  });

  it('search spans entries and article headings, grouped, and is itself a step', () => {
    mount();
    const search = find('.kn-search input') as HTMLInputElement;
    const type = (text: string): void => {
      search.value = text;
      search.dispatchEvent(new Event('input'));
    };
    click('[data-tab="encyclopedia"]');
    type('sight');
    expect(find('.kn-row').dataset.go).toBe('article:fog');
    expect(find('.on-section').textContent).toContain('1');
    click('.kn-row');
    expect(selectedTab()).toBe('mechanics');
    back();
    expect(search.value).toBe('sight');
    back();
    expect(search.value).toBe('');
    expect(selectedTab()).toBe('encyclopedia');
    type('zz');
    expect(view.element.querySelector('.kn-search-empty')).not.toBeNull();
    type('');
    expect((find('.kn-back') as HTMLButtonElement).disabled).toBe(false);
    expect(view.element.querySelector('.stub-encyclopedia')).not.toBeNull();
  });
});
