// @vitest-environment jsdom

import {
  JOB_BABY_FEMALE,
  JOB_CHILD_MALE,
  JOB_CIVILIST,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import { messages } from '@open-northland/i18n';
import type { HudModel } from '@open-northland/render';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createHudSummary, type HudSummaryDeps } from '../../../../src/hud/dom/system/summary.js';
import type { StockShortages } from '../../../../src/hud/summary/shortages.js';
import { emptySummaryDeps } from '../../../support/summary-deps.js';

afterEach(() => {
  document.body.replaceChildren();
});

const GOODS = ['wood', 'stone', 'brick', 'leather', 'spice'];
const NARROW = 200;

const model = (civilians: number, held: Readonly<Record<string, number>> = {}): HudModel => ({
  tick: 1,
  player: 0,
  population: civilians,
  jobs: [{ jobType: JOB_CIVILIST, count: civilians, female: 0 }],
  stocks: Object.entries(held).map(([id, amount]) => ({ goodType: GOODS.indexOf(id), amount })),
});

function mounted(over: Partial<HudSummaryDeps> = {}) {
  const summary = createHudSummary(emptySummaryDeps({ goodIdOf: (type) => GOODS[type], ...over }));
  document.body.append(summary.element);
  onTestFinished(() => summary.dispose());
  const all = <T extends HTMLElement>(selector: string): T[] => [
    ...summary.element.querySelectorAll<T>(selector),
  ];
  return {
    summary,
    all,
    /** The stock counters on show, after the residents' group. */
    counters: () =>
      all('.on-resource')
        .slice(1)
        .filter((group) => !group.hidden),
  };
}

describe('the summary counters', () => {
  it('counts the free men up to nine beside all the men, without those on a course', () => {
    const { summary, all } = mounted({ civiliansOnCourse: () => 2 });
    const free = (civilians: number): string | null => {
      summary.update(model(civilians));
      return all('.on-bar__free')[0]?.textContent ?? null;
    };
    expect([2, 5, 11, 12].map(free)).toEqual(['', '3', '9', '9+']);
  });

  it('counts the children with the grown of their sex, on the counters and as the last row under each', () => {
    const { summary, all } = mounted();
    const jobs = [
      { jobType: JOB_CIVILIST, count: 3, female: 0 },
      { jobType: JOB_WOMAN, count: 4, female: 4 },
      { jobType: JOB_CHILD_MALE, count: 2, female: 0 },
      { jobType: JOB_BABY_FEMALE, count: 1, female: 1 },
    ];
    summary.update({ ...model(0), population: 10, jobs });
    const counters = all('.on-resource:first-child .on-bar__count > b').map((figure) => figure.textContent);
    expect(counters).toEqual(['5', '5']);
    const copy = messages().hud.summary;
    const rows = all('.on-resource:first-child .on-tip__row').map((row) => row.textContent);
    expect(rows).toEqual([
      `${copy.men}5`,
      `${copy.workers}0`,
      `${copy.builders}0`,
      `${copy.civilians}3`,
      `${copy.free}3`,
      `${copy.soldiers}0`,
      `${copy.boys}2`,
      `${copy.women}5`,
      copy.housedFamilies,
      `${copy.girls}1`,
      `${copy.total}10`,
    ]);
  });

  it('tells the families housed, read only while the breakdown is open', () => {
    let families = 14;
    const housing = vi.fn(() => ({ families, places: 20 }));
    const { summary, all } = mounted({ housing });
    const housed = (): (string | null)[] =>
      all('.on-tip__row b')
        .map((figure) => figure.textContent)
        .filter((text) => text?.includes('/') === true);
    summary.update(model(1));
    expect(housing).not.toHaveBeenCalled();
    all('.on-resource')[0]?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(housed()).toEqual(['14 / 20']);
    families = 15;
    summary.update(model(1));
    expect(housed()).toEqual(['15 / 20']);
  });

  it('tells who carries a good under its row, read only while its breakdown is open', () => {
    let carrying = 5;
    const carriers = vi.fn(
      () =>
        new Map([
          ['giveSpice', { soldiers: { carrying, men: 20 }, settlers: { carrying: 0, men: 0 } }],
        ] as const),
    );
    const { summary, all, counters } = mounted({ carriers });
    const shares = (): (string | null)[] =>
      all('.on-tip__row--sub:not([hidden]) b')
        .map((figure) => figure.textContent)
        .filter((text) => text?.includes('/') === true);
    summary.update(model(1, { spice: 11, leather: 3 }));
    expect(carriers).not.toHaveBeenCalled();
    const spice = counters().find(
      (group) => group.querySelector('.on-tip__row--good')?.textContent === 'spice11',
    );
    spice?.dispatchEvent(new MouseEvent('mouseenter'));
    // A side with nobody to carry it has no row.
    expect(shares()).toEqual(['5 / 20']);
    carrying = 6;
    summary.update(model(1, { spice: 10, leather: 3 }));
    expect(shares()).toEqual(['6 / 20']);
  });

  it('joins groups in a narrow room without losing a unit, and parts them when the room is back', () => {
    const { summary, counters } = mounted();
    summary.update(model(0, { wood: 40, brick: 7, leather: 3 }));
    const figures = (): number[] =>
      counters().map((group) => Number(group.querySelector('.on-bar__count b')?.textContent));
    const wide = figures();
    summary.setRoom(NARROW);
    const narrow = figures();
    expect(narrow.length).toBeLessThan(wide.length);
    expect(narrow).toContain(50);
    summary.setRoom(10 * NARROW);
    expect(figures()).toEqual(wide);
  });

  it('marks the counter of a short good, joined or not, and says which it is', () => {
    const shortages = {
      goods: new Map([['brick', { level: 'missing', minutes: null }]] as const),
      food: null,
    };
    const { summary, all } = mounted({ shortages: () => shortages, madeGoods: () => new Set(['brick']) });
    summary.update(model(0, { wood: 40 }));
    const marked = (): string[] =>
      all('.on-bar__good[data-level]').map(
        (ring) => ring.closest('button')?.getAttribute('aria-label') ?? '',
      );
    expect(marked()).toHaveLength(1);
    summary.setRoom(NARROW);
    expect(marked()).toHaveLength(1);
    expect(marked()[0]).toContain('brick');
  });

  it('lists a good only other nations make once some is on hand, and the nation’s own always', () => {
    const { summary, all } = mounted({ madeGoods: () => new Set(['brick', 'wood']) });
    const listed = (held: Readonly<Record<string, number>>): string[] => {
      summary.update(model(0, held));
      return all('.on-tip__row--good > span:first-child').map((name) => name.textContent ?? '');
    };
    expect(listed({}).sort()).toEqual(['brick', 'wood']);
    expect(listed({ stone: 1 }).sort()).toEqual(['brick', 'stone', 'wood']);
  });

  it('shows what changed while the clock stands, and hands the keyboard on when counters join', () => {
    const none: StockShortages = { goods: new Map(), food: null };
    let shortages = none;
    const { summary, all } = mounted({ shortages: () => shortages, madeGoods: () => new Set(['leather']) });
    const paused = model(0, { wood: 40 });
    summary.update(paused);
    shortages = { ...none, goods: new Map([['leather', { level: 'low', minutes: 3 }]]) };
    summary.update(paused);
    const ringed = all('.on-bar__good[data-level]')[0]?.closest('button');
    expect(ringed?.getAttribute('aria-label')).toContain('leather');
    ringed?.focus();
    summary.setRoom(NARROW);
    expect(ringed?.isConnected).toBe(false);
    expect(document.activeElement?.getAttribute('aria-label')).toContain('leather');
    expect(document.activeElement?.getAttribute('aria-expanded')).toBe('true');
  });
});
