// @vitest-environment jsdom

import { beforeEach, expect, it, vi } from 'vitest';
import type { MarketModel, MarketRow } from '../../../../src/hud/details-panel/model/index.js';
import type { BuildingPanelDeps } from '../../../../src/hud/dom/building-panel/actions.js';
import { createMarketSection } from '../../../../src/hud/dom/building-panel/market.js';
import { warmBuildingModel } from '../../../../src/hud/dom/building-panel/warm-model.js';
import { marketCategoryTab } from '../../../../src/hud/good-categories.js';

const BAZAAR = 7;
const NOT_TRADED = { units: 0, value: 0 };
const WOOD: MarketRow = {
  goodType: 5,
  goodId: 'wood',
  label: 'Drewno',
  category: marketCategoryTab('wood'),
  amount: 3,
  capacity: 10,
  pricePct: 80,
  sell: { price: 16, on: true, waits: false, traded: NOT_TRADED },
  buy: { price: 24, on: false, waits: false, traded: NOT_TRADED },
};
const GOLD: MarketRow = {
  ...WOOD,
  goodType: 7,
  goodId: 'gold',
  label: 'Złoto',
  pricePct: 260,
  sell: { price: 312, on: false, waits: false, traded: NOT_TRADED },
  buy: { price: 468, on: true, waits: true, traded: NOT_TRADED },
};
const IRON: MarketRow = {
  ...WOOD,
  goodType: 6,
  goodId: 'iron',
  label: 'Żelazo',
  sell: null,
  buy: { price: 450, on: false, waits: false, traded: NOT_TRADED },
};
const SHOES: MarketRow = {
  ...WOOD,
  goodType: 30,
  goodId: 'shoes',
  label: 'Buty',
  category: marketCategoryTab('shoes'),
  sell: { price: 60, on: false, waits: false, traded: NOT_TRADED },
  buy: { price: 180, on: false, waits: false, traded: NOT_TRADED },
};
const setMarketDeal = vi.fn();
const setStorageMinimum = vi.fn();

function sectionOf(
  control: MarketModel['control'] = true,
  rows: readonly MarketRow[] = [WOOD, GOLD, IRON],
  spoils: MarketModel['spoils'] = null,
) {
  const deps = { icons: () => {}, building: { setMarketDeal, setStorageMinimum } };
  const section = createMarketSection(deps as unknown as BuildingPanelDeps);
  const market: MarketModel = {
    building: BAZAAR,
    value: 120,
    purse: 600,
    spoils,
    sellFloorPct: 40,
    buyCeilingPct: 250,
    rows,
    control,
  };
  section.update(
    { ...warmBuildingModel([]), market, storageMinimum: { player: 0, minimums: {}, good: null, control } },
    true,
  );
  const lines = section.element.querySelectorAll<HTMLElement>('.on-market-row');
  const names = () =>
    [...section.element.querySelectorAll('.on-market-row .on-cargo-row__name')].map((n) => n.textContent);
  const tabs = section.element.querySelectorAll<HTMLElement>('.on-tab:not([hidden])');
  const price = (line: number, side: number) =>
    lines[line]?.querySelectorAll<HTMLElement>('.on-market-price')[side] as HTMLElement;
  return { element: section.element, lines, names, tabs, price };
}

beforeEach(() => vi.clearAllMocks());

it('starts, stops and turns a trade by the price under its column', () => {
  const { price } = sectionOf();
  price(0, 0).click();
  price(0, 1).click();
  price(1, 0).click();
  expect(setMarketDeal.mock.calls).toEqual([
    [BAZAAR, WOOD.goodType, 'none'],
    [BAZAAR, WOOD.goodType, 'buy'],
    [BAZAAR, GOLD.goodType, 'sell'],
  ]);
});

it('offers no sale of a good that may only be bought', () => {
  const { lines, price } = sectionOf();
  expect(lines[2]?.querySelectorAll('.on-market-price')).toHaveLength(1);
  expect(lines[2]?.querySelector<HTMLElement>('.on-market-buy-only')?.dataset.tip).toContain('Żelazo');
  price(2, 0).click();
  expect(setMarketDeal.mock.calls).toEqual([[BAZAAR, IRON.goodType, 'buy']]);
});

it('says why the merchants wait at a price past their limit', () => {
  const { price } = sectionOf();
  expect(price(1, 1).textContent).toBe('468');
  expect(price(1, 1).dataset.tip).toContain('250%');
  expect(price(0, 1).dataset.tip).not.toContain('250%');
});

it('sets the storage minimum of the good picked on the list', () => {
  const { element, lines } = sectionOf();
  const more = () => element.querySelectorAll<HTMLElement>('.on-building-minimum button')[1];
  lines[1]?.click();
  more()?.click();
  expect(setStorageMinimum).toHaveBeenCalledWith(0, GOLD.goodType, expect.any(Number));
  expect(setMarketDeal).not.toHaveBeenCalled();
});

it('lists the goods of the open tab alone, opening on the first good in trade', () => {
  const idle = { ...WOOD, sell: { price: 16, on: false, waits: false, traded: NOT_TRADED } };
  const { names, tabs } = sectionOf(true, [
    idle,
    { ...SHOES, buy: { price: 180, on: true, waits: false, traded: NOT_TRADED } },
  ]);
  expect(tabs).toHaveLength(2);
  expect(names()).toEqual(['Buty']);
  tabs[0]?.click();
  expect(names()).toEqual(['Drewno']);
});

it('keeps every good in trade in view and opens its tab on a press', () => {
  const { element, names } = sectionOf(true, [
    WOOD,
    { ...SHOES, buy: { price: 180, on: true, waits: false, traded: NOT_TRADED } },
  ]);
  const orders = element.querySelectorAll<HTMLElement>('.on-market-order');
  expect([...orders].map((order) => order.ariaLabel?.split('\n')[0])).toEqual([
    'Sprzedaż: Drewno',
    'Kupno: Buty',
  ]);
  expect(names()).toEqual(['Drewno']);
  orders[1]?.click();
  expect(names()).toEqual(['Buty']);
  expect(element.querySelector('.on-cargo-row--picked')?.textContent).toContain('Buty');
});

it('gives no orders in a house of another seat', () => {
  const { price } = sectionOf('Zasady ustala właściciel');
  price(0, 1).click();
  expect(setMarketDeal).not.toHaveBeenCalled();
});

it('tells what war brought the market and what the next enemy is worth', () => {
  const { element } = sectionOf(true, [WOOD], {
    lastMinute: 242,
    total: 12_340,
    pct: 72,
    next: { soldier: 43, civilian: 21, building: 129 },
  });
  const line = element.querySelector<HTMLElement>('.on-market-spoils');
  expect(line?.hidden).toBe(false);
  expect(line?.textContent).toContain('72%');
  const figures = [...(line?.querySelectorAll('b') ?? [])].map((figure) => figure.textContent);
  expect(figures).toEqual(['+242/min', expect.stringMatching(/^12.340\/gra$/)]);
  expect(line?.dataset.tip).toContain('43');
  expect(line?.dataset.tip).toMatch(/129 za każde 10.000/);
  expect(sectionOf().element.querySelector<HTMLElement>('.on-market-spoils')?.hidden).toBe(true);
});

it('tells what it sold and bought over the whole game, in all and by good', () => {
  const { element, lines } = sectionOf(true, [
    { ...WOOD, sell: { price: 16, on: true, waits: false, traded: { units: 12, value: 240 } } },
    { ...SHOES, sell: { price: 60, on: false, waits: false, traded: { units: 30, value: 1_500 } } },
  ]);
  const [sold, bought] = element.querySelectorAll<HTMLElement>('.on-market-orders__side');
  expect(sold?.dataset.tip?.split('\n')).toEqual([
    expect.stringMatching(/^Sprzedane w całej grze: 42 szt\. za 1.?740$/),
    expect.stringMatching(/^Buty: 30 szt\. za 1.?500$/),
    'Drewno: 12 szt. za 240',
  ]);
  expect(bought?.dataset.tip).toBe('Kupione w całej grze: brak');
  const wood = lines[0]?.querySelector<HTMLElement>('.on-cargo-row__name')?.dataset.tip;
  expect(wood).toContain('Sprzedane w całej grze: 12 szt. za 240');
  expect(wood).toContain('Kupione w całej grze: brak');
});
