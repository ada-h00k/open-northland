// @vitest-environment jsdom
import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ACTIVE_EFFECT_ORDER,
  type ActiveEffect,
} from '../../../../src/hud/details-panel/model/active-effects/index.js';
import {
  cellLines,
  createEffectsStrip,
  EFFECT_STRIP_CELLS,
  effectCells,
  effectLines,
} from '../../../../src/hud/dom/settler-panel/effects.js';

const TIMED_SECONDS = 75;

function effect(kind: ActiveEffect['kind'], over: Partial<ActiveEffect> = {}): ActiveEffect {
  return {
    kind,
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

  it('says what the effect changes, then how long it lasts or what ends it', () => {
    expect(effectLines(effect('relief', { secondsLeft: TIMED_SECONDS }))).toEqual([
      'relief text',
      '1:15 left.',
    ]);
    expect(effectLines(effect('starving', { until: 'Until he eats.' }))).toEqual([
      'starving text',
      'Until he eats.',
    ]);
  });

  it('keeps the mark of a state that stays when another joins before it', () => {
    const strip = createEffectsStrip();
    strip.update([effect('chilled')]);
    const [chilled] = strip.element.children;
    strip.update([effect('poisoned'), effect('chilled')]);
    expect(strip.element.children).toHaveLength(2);
    expect(strip.element.children[1]).toBe(chilled);
    strip.update([effect('poisoned')]);
    expect(strip.element.children).toHaveLength(1);
  });

  it('gives every effect its own cell while they fit, else lists the rest under the last one', () => {
    const fitting = ACTIVE_EFFECT_ORDER.slice(0, EFFECT_STRIP_CELLS).map((kind) => effect(kind));
    expect(effectCells(fitting).map((cell) => cell.kind)).toEqual(fitting.map(() => 'effect'));
    const cells = effectCells([...fitting, effect('ageless')]);
    expect(cells).toHaveLength(EFFECT_STRIP_CELLS);
    const last = cells.at(-1);
    expect(last?.kind).toBe('more');
    const left = fitting.at(-1)?.kind;
    expect(last === undefined ? [] : cellLines(last)).toEqual([
      '',
      left,
      `${left} text`,
      '',
      'ageless',
      'ageless text',
    ]);
  });
});
