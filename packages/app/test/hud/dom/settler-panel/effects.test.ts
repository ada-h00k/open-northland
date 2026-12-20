import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ActiveEffect } from '../../../../src/hud/details-panel/model/index.js';
import {
  cellTooltip,
  EFFECT_STRIP_CELLS,
  effectCells,
  effectTooltip,
} from '../../../../src/hud/dom/settler-panel/effects.js';

const TIMED_SECONDS = 75;

function effect(kind: ActiveEffect['kind'], over: Partial<ActiveEffect> = {}): ActiveEffect {
  return {
    kind,
    icon: 'relief',
    tone: 'boon',
    title: kind,
    text: `${kind} text`,
    secondsLeft: null,
    until: null,
    ...over,
  };
}

describe('effects strip', () => {
  let previous = currentLocale();
  beforeEach(() => {
    previous = currentLocale();
    setActiveLocale('eng');
  });
  afterEach(() => setActiveLocale(previous));

  it('names the effect, says what it changes, then how long it lasts or what ends it', () => {
    expect(effectTooltip(effect('drainRelief', { secondsLeft: TIMED_SECONDS }))).toBe(
      'drainRelief\ndrainRelief text\n1:15 left.',
    );
    expect(effectTooltip(effect('starving', { until: 'Until he eats.' }))).toBe(
      'starving\nstarving text\nUntil he eats.',
    );
    expect(effectTooltip(effect('mapRules'))).toBe('mapRules\nmapRules text');
  });

  it('shows every effect that fits, else the first ones and one cell for the rest', () => {
    const three = [effect('frost'), effect('starving'), effect('tired')];
    expect(effectCells(three).map((cell) => cell.kind)).toEqual(['effect', 'effect', 'effect']);
    const four = [...three, effect('drainRelief')];
    const cells = effectCells(four);
    expect(cells).toHaveLength(EFFECT_STRIP_CELLS);
    const rest = cells[EFFECT_STRIP_CELLS - 1];
    expect(rest?.kind).toBe('more');
    expect(rest === undefined ? '' : cellTooltip(rest)).toBe(
      'tired\ntired text\n\ndrainRelief\ndrainRelief text',
    );
  });
});
