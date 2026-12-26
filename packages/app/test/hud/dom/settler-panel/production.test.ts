// @vitest-environment jsdom

import { components } from '@open-northland/sim';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PriestTaskRow, SettlerPanelModel } from '../../../../src/hud/details-panel/model/index.js';
import { PRODUCTION_UNLIMITED } from '../../../../src/hud/details-panel/model/index.js';
import type { SettlerPanelDeps } from '../../../../src/hud/dom/settler-panel/actions.js';
import { createProductionSection } from '../../../../src/hud/dom/settler-panel/production.js';
import { warmModel } from '../../../../src/hud/dom/settler-panel/warm-model.js';

const PRIEST = 7;

const taskRow = (task: components.PriestTask, on: boolean): PriestTaskRow => ({
  task,
  label: task,
  tooltip: '',
  locked: null,
  count: on ? PRODUCTION_UNLIMITED : 0,
});

const priestModel = (tasks: components.PriestTaskSet): SettlerPanelModel => ({
  ...warmModel([]),
  entityId: PRIEST,
  production: { kind: 'priest', rows: components.PRIEST_TASKS.map((task) => taskRow(task, tasks[task])) },
});

describe("the production section of a priest's panel", () => {
  const setPriestTask = vi.fn();
  let model = priestModel({ bless: true, grace: false });
  const section = createProductionSection(
    { actions: { setPriestTask } } as unknown as SettlerPanelDeps,
    () => model,
  );
  const rowOf = (task: components.PriestTask): Element | undefined =>
    [...section.element.querySelectorAll('.on-prod-row')].find((item) => item.textContent === task);
  const press = (task: components.PriestTask, ctrlKey: boolean) =>
    rowOf(task)
      ?.querySelector('.on-round')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey }));

  beforeEach(() => {
    setPriestTask.mockClear();
    model = priestModel({ bless: true, grace: false });
    section.update(model, true);
  });

  it('dims the task he leaves, and says which he does', () => {
    const states = components.PRIEST_TASKS.map((task) => {
      const row = rowOf(task);
      return [
        row?.classList.contains('on-prod-row--stopped'),
        row?.querySelector('.on-round')?.getAttribute('aria-pressed'),
      ];
    });
    expect(states).toEqual([
      [false, 'true'],
      [true, 'false'],
    ]);
  });

  it("sets the task alone with its picture, and with Ctrl turns it as a good's button does", () => {
    press('grace', false);
    press('grace', true);
    press('bless', true);
    expect(setPriestTask.mock.calls).toEqual([
      [PRIEST, 'grace', 'only'],
      [PRIEST, 'grace', 'on'],
      [PRIEST, 'bless', 'off'],
    ]);
  });

  it('gives way to the products of a person who makes goods', () => {
    section.update(warmModel(['wood']), true);
    expect(rowOf('bless')).toBeUndefined();
    expect(section.element.querySelector('.on-counter')).not.toBeNull();
  });
});
