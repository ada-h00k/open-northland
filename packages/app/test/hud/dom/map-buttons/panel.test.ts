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

  it('changes a cost in place, so a press in flight keeps its button', () => {
    const plane = document.createElement('div');
    const panel = createMapButtonsPanel({ plane, keyLabel: () => null, onPress: () => {}, cue: () => {} });
    const costing = (amount: number): MapButtonRow => ({
      ...rite(OWN_BUTTONS.divineCare, 300),
      cost: [{ good: 'grace', amount, onHand: 300 }],
    });
    const button = () => plane.querySelector(`[data-button="${OWN_BUTTONS.divineCare}"]`);
    panel.update([costing(190)], true);
    panel.reveal();
    const pressed = button();
    expect(pressed?.querySelector('.on-act__cost')?.textContent).toBe('190 grace');
    panel.update([costing(200)], true);
    expect(button()).toBe(pressed);
    expect(pressed?.querySelector('.on-act__cost')?.textContent).toBe('200 grace');
    panel.dispose();
  });
});
