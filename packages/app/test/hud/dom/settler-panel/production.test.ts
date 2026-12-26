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
  const switchOf = (task: components.PriestTask) =>
    rowOf(task)?.querySelector<HTMLElement>('[role="switch"]');

  beforeEach(() => {
    setPriestTask.mockClear();
    model = priestModel({ bless: true, grace: false });
    section.update(model, true);
  });

  it('shows each task as a switch and turns the pressed one alone', () => {
    expect(switchOf('bless')?.getAttribute('aria-checked')).toBe('true');
    expect(switchOf('grace')?.getAttribute('aria-checked')).toBe('false');
    switchOf('grace')?.click();
    switchOf('bless')?.click();
    expect(setPriestTask.mock.calls).toEqual([
      [PRIEST, 'grace', 'on'],
      [PRIEST, 'bless', 'off'],
    ]);
  });

  it("sets the task alone with its picture, and with Ctrl turns it as a good's button does", () => {
    const face = rowOf('grace')?.querySelector('.on-round');
    face?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    face?.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(setPriestTask.mock.calls).toEqual([
      [PRIEST, 'grace', 'only'],
      [PRIEST, 'grace', 'on'],
    ]);
  });

  it('gives way to the products of a person who makes goods', () => {
    section.update(warmModel(['wood']), true);
    expect(section.element.querySelector('[role="switch"]')).toBeNull();
    expect(section.element.querySelector('.on-counter')).not.toBeNull();
  });
});
