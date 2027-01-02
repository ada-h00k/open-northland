// @vitest-environment jsdom

import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import type { HomeTaxModel } from '../../../../src/hud/details-panel/model/index.js';
import { nextTax } from '../../../../src/hud/dom/building-panel/home-tax.js';

const TAX: HomeTaxModel = { label: 'Coin', lies: false, pct: 40, minutesLeft: 9, families: 5, payers: 4 };

describe('building panel home tax', () => {
  const copy = () => messages().hud.buildingPanel.homeTax;

  it('tells the minutes left while the bar fills', () => {
    expect(nextTax(TAX)).toContain('9');
  });

  it('says nothing beside a coin that lies there', () => {
    expect(nextTax({ ...TAX, lies: true })).toBe('');
    expect(nextTax({ ...TAX, lies: true, payers: 0, minutesLeft: null })).toBe('');
  });

  it('tells that nobody pays', () => {
    expect(nextTax({ ...TAX, payers: 0, minutesLeft: null })).toBe(copy().nobodyPays);
  });
});
