// @vitest-environment jsdom

import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import { createCardLink, createHoverCard, type HoverCard } from '../../../src/hud/dom/hover-card.js';
import type { BuildingHoverModel, HoverCardModel, HoverCardRow } from '../../../src/hud/hover-card/model.js';

const HOUSE = 7;
const OTHER_HOUSE = 8;

/** A card that records what it was asked to show, as the DOM one would draw it. */
function recordingCard(): HoverCard & { shows: number } {
  let shown: HoverCardModel | null = null;
  return {
    shows: 0,
    show(_x, _y, model): void {
      this.shows += 1;
      shown = model;
    },
    hide(): void {
      shown = null;
    },
    showing: () => shown,
    dispose(): void {},
  };
}

function house(id: number, amount: number): BuildingHoverModel {
  return {
    kind: 'building',
    entityId: id,
    title: `house ${id}`,
    state: null,
    owner: null,
    health: null,
    rows: [{ label: 'wood', amount }],
  };
}

describe('card link', () => {
  const POINT = { clientX: 10, clientY: 20 };

  it('follows a resting cursor’s house each tick and goes with a changed house', () => {
    const card = recordingCard();
    let amount = 1;
    const link = createCardLink(card, (id) => house(id, amount));
    link.hover(HOUSE, POINT);
    amount = 2;
    link.update(HOUSE);
    expect(card.showing()).toMatchObject({ rows: [{ amount: 2 }] });
    link.update(OTHER_HOUSE);
    expect(card.showing()).toBeNull();
  });

  it('stays down once its owner hid the card, and leaves a card another link took', () => {
    const card = recordingCard();
    const first = createCardLink(card, (id) => house(id, 1));
    const second = createCardLink(card, (id) => house(id, 1));
    first.hover(HOUSE, POINT);
    card.hide();
    first.update(HOUSE);
    expect(card.showing()).toBeNull();
    first.hover(HOUSE, POINT);
    second.hover(OTHER_HOUSE, POINT);
    first.hover(null, null);
    expect(card.showing()).toMatchObject({ entityId: OTHER_HOUSE });
  });
});

describe('hover card lines', () => {
  it('captions what a workshop uses and what it makes, and no line of a plain store', () => {
    const plane = document.createElement('div');
    const card = createHoverCard({
      plane,
      scale: () => 1,
      icons: () => {},
      uiString: (_table, _id, fallback) => fallback,
    });
    const linesOver = (rows: readonly HoverCardRow[]): (string | null)[] => {
      card.show(0, 0, { ...house(HOUSE, 0), rows });
      return [...plane.querySelectorAll('.on-hovercard__rows > p')].map((line) => line.textContent);
    };
    const { stockUses, stockMakes } = messages().hud.buildingPanel;
    const bread = { label: 'bread', amount: 2 };

    expect(
      linesOver([
        { label: 'flour', amount: 4, craft: 'uses' },
        { label: 'water', amount: 3, craft: 'uses' },
        { ...bread, craft: 'makes' },
      ]),
    ).toEqual([stockUses, 'flour4', 'water3', stockMakes, 'bread2']);
    expect(linesOver([{ ...bread, craft: 'makes' }])).toEqual([stockMakes, 'bread2']);
    // The same good in a store, so only the caption tells the two cards apart.
    expect(linesOver([bread])).toEqual(['bread2']);
    card.dispose();
  });
});
