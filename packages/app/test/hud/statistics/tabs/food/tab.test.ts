// @vitest-environment jsdom

import { currentLocale, messages, setActiveLocale } from '@open-northland/i18n';
import { TICKS_PER_MINUTE } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StatisticsTab } from '../../../../../src/hud/statistics/tab.js';
import { createFoodTab } from '../../../../../src/hud/statistics/tabs/food/tab.js';
import { historyOf, seatPerson, seatStatistics, tabDeps } from '../../../../support/statistics.js';

const locale = currentLocale();
const content = sandboxContent();
const typeOf = (id: string): number => {
  const good = content.goods.find((g) => g.id === id);
  if (good === undefined) throw new Error(`no good '${id}'`);
  return good.typeId;
};
const FOOD = typeOf('food_simple');
const CAKES = typeOf('food_extra');
const BREAD = typeOf('bread');
const CROCKERY = typeOf('crockery');
const MEAD = typeOf('mead');
const TICKS = [TICKS_PER_MINUTE];

const PEOPLE = [seatPerson(1), seatPerson(2, { hunger: 'hungry' }), seatPerson(3, { hunger: 'starving' })];

let tab: StatisticsTab | null = null;
const selections: [readonly number[], boolean][] = [];

function mount(): StatisticsTab {
  const made = createFoodTab(
    tabDeps(content, { people: () => PEOPLE, select: (ids, show) => selections.push([ids, show]) }),
  );
  document.body.append(made.element);
  made.show?.();
  tab = made;
  return made;
}

beforeEach(() => {
  setActiveLocale('eng');
  selections.length = 0;
});
afterEach(() => {
  tab?.dispose();
  tab = null;
  setActiveLocale(locale);
});

describe('food section', () => {
  it('shows the empty line until food is made or eaten, then its tables, cakes only once eaten', () => {
    const { element, update } = mount();
    const empty = element.querySelector<HTMLElement>(':scope > .on-stats-empty');
    const frame = { range: null, shown: null, nowTick: TICKS_PER_MINUTE };
    update({ ...frame, stats: seatStatistics({ history: historyOf(TICKS) }) });
    expect(empty?.hidden).toBe(false);

    const history = {
      ...historyOf(TICKS, { adultWomen: [2] }),
      foodMade: new Map([[BREAD, [3]]]),
      foodUsed: [{ use: 'women' as const, goodType: FOOD, units: [2] }],
    };
    update({ ...frame, stats: seatStatistics({ history }) });
    expect(empty?.hidden).toBe(true);
    const copy = messages().hud.statisticsFood;
    const rowsOf = (part: string): string[] =>
      [...element.querySelectorAll(`.on-stats-food__part--${part} .on-grid__row`)].map(
        (row) => row.textContent ?? '',
      );
    expect(rowsOf('sources')).toEqual([expect.stringContaining(`good ${BREAD}`)]);
    expect(rowsOf('uses')).toEqual([expect.stringContaining(copy.useNames.women)]);
    expect(rowsOf('reasons')).toEqual([expect.stringContaining(copy.reasonNames.time)]);
    const cakesHidden = (): unknown =>
      [...element.querySelectorAll<HTMLElement>('.on-grid__th')].find((head) =>
        head.textContent?.includes(`good ${CAKES}`),
      )?.hidden;
    expect(cakesHidden()).toBe(true);
    const dessert = { use: 'women' as const, goodType: CAKES, units: [1] };
    update({
      ...frame,
      stats: seatStatistics({ history: { ...history, foodUsed: [...history.foodUsed, dessert] } }),
    });
    expect(cakesHidden()).toBe(false);
  });

  it('names what the crockery added, and lists the goods that spare food in place of the line saying none was used', () => {
    const { element, update } = mount();
    const copy = messages().hud.statisticsFood;
    const none = element.querySelector<HTMLElement>('.on-stats-food__none');
    const history = {
      ...historyOf(TICKS, { adultWomen: [2], mealEnergy: [80] }),
      foodMade: new Map([[CROCKERY, [3]]]),
      foodUsed: [{ use: 'women' as const, goodType: FOOD, units: [2] }],
    };
    const frame = { range: null, shown: null, nowTick: TICKS_PER_MINUTE };
    update({ ...frame, stats: seatStatistics({ history }) });
    expect(element.querySelector('.on-stats-food__part--sources')?.textContent).toContain(copy.crockeryFood);
    expect(none?.hidden).toBe(false);

    const sipped = { ...history, aidUses: new Map([[MEAD, [4]]]), aidEnergy: new Map([[MEAD, [80]]]) };
    update({ ...frame, stats: seatStatistics({ history: sipped }) });
    expect(none?.hidden).toBe(true);
    const row = element.querySelector('.on-stats-food__part--savers .on-grid__row');
    expect(row?.textContent).toContain(`good ${MEAD}`);
  });

  it('selects the hungry and the starving on a press of their count', () => {
    const { element } = mount();
    const hungry = element.querySelector<HTMLButtonElement>('.on-stats-food__hungry');
    expect(hungry?.textContent).toContain('2, starving: 1');
    hungry?.click();
    expect(selections).toEqual([[[2, 3], true]]);
  });
});
