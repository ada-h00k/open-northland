// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { createMapButtonsPanel } from '../../../../src/hud/dom/map-buttons/panel.js';
import { type MapButtonRow, OWN_BUTTONS } from '../../../../src/hud/dom/map-buttons/rows.js';

const rite = (button: number, held: number): MapButtonRow => ({
  button,
  caption: `Rite ${button}`,
  hint: null,
  icon: 'goldenAge',
  slot: null,
  locked: false,
  lockReason: null,
  waitSeconds: 0,
  cost: [],
  payable: true,
  own: { status: '', ready: true, store: { icon: 'grace', label: 'Grace', held, max: 2500, hint: '' } },
  armed: false,
});

describe('map buttons panel', () => {
  it('shows a store its buttons share once, over the first of them, and keeps the figure current', () => {
    const plane = document.createElement('div');
    const panel = createMapButtonsPanel({ plane, keyLabel: () => null, onPress: () => {}, cue: () => {} });
    const rites = (held: number) => [rite(OWN_BUTTONS.divineCare, held), rite(OWN_BUTTONS.goldenAge, held)];
    const stores = () => [...plane.querySelectorAll('.on-acts__store')].map((line) => line.textContent);
    panel.update(rites(200), true);
    panel.reveal();
    expect(stores()).toEqual(['Grace200/2500']);
    panel.update(rites(300), true);
    expect(stores()).toEqual(['Grace300/2500']);
    panel.dispose();
  });
});
