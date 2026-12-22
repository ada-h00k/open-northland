// @vitest-environment jsdom

import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { components, systems, TICKS_PER_MINUTE } from '@open-northland/sim';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StatisticsTab } from '../../../../../src/hud/statistics/tab.js';
import { createExperienceTab } from '../../../../../src/hud/statistics/tabs/experience/tab.js';
import { historyOf, seatPerson, seatStatistics, tabDeps } from '../../../../support/statistics.js';
import { experienceContent, JOINER } from './support.js';

const locale = currentLocale();
const POINT = systems.EXPERIENCE_XP_PER_POINT;
const NOW = 10 * TICKS_PER_MINUTE;
const PLANK = 1;
const JOINER_MAN = 1;

let tab: StatisticsTab | null = null;
const selections: [readonly number[], boolean][] = [];

function mount(): HTMLElement {
  const skill = new Map([[JOINER.typeId, systems.EXPERIENCE_MASTERY_XP]]);
  const made = createExperienceTab(
    tabDeps(experienceContent, {
      tick: () => NOW,
      people: () => [seatPerson(JOINER_MAN, { jobType: JOINER.jobType, skill })],
      select: (ids, show) => selections.push([ids, show]),
    }),
  );
  tab = made;
  document.body.append(made.element);
  const key = components.workGoodKey(JOINER.typeId, PLANK);
  const history = {
    ...historyOf([NOW]),
    skillWorked: new Map([[JOINER.typeId, [30 * POINT]]]),
    skillRaised: new Map([[JOINER.typeId, [10 * POINT]]]),
    unitsBase: new Map([[key, [200]]]),
    unitsSkill: new Map([[key, [50]]]),
    unitsTool: new Map([[key, [70]]]),
  };
  made.show?.();
  made.update({ stats: seatStatistics({ history }), range: null, shown: null, nowTick: NOW });
  return made.element;
}

const textOf = (root: HTMLElement, selector: string): string[] =>
  [...root.querySelectorAll<HTMLElement>(selector)].filter((n) => !n.hidden).map((n) => n.textContent ?? '');

describe('the experience tab', () => {
  beforeEach(() => setActiveLocale('eng'));
  afterEach(() => {
    tab?.dispose();
    tab = null;
    selections.length = 0;
    setActiveLocale(locale);
  });

  it('splits the points and the extra units by what gave them, a nation without a bonus unnamed', () => {
    const root = mount();
    expect(textOf(root, '.on-stats-split__total')).toEqual(['40 pts', '+5 units']);
    expect(textOf(root, '.on-stats-split__key')).toEqual([
      'Work30(75%)',
      'Parchment10(25%)',
      'Work and Parchment5(100%)',
    ]);
  });

  it('selects a trade’s people, and opens it onto all it made of each good', () => {
    const root = mount();
    root.querySelector<HTMLElement>('.on-stats-exp__track')?.click();
    expect(selections).toEqual([[[JOINER_MAN], true]]);
    root.querySelector<HTMLElement>('.on-stats-exp__track .on-stats-go')?.click();
    const good = root.querySelector<HTMLElement>('.on-stats-exp__member');
    expect(good?.querySelector('.on-stats-exp__points')?.textContent).toBe('32 units in all');
    expect(good?.querySelector('.on-stats-exp__gain')?.textContent).toBe('+5 units (16%)');
  });
});
