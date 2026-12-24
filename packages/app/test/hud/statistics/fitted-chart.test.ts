// @vitest-environment jsdom

import { TICKS_PER_MINUTE } from '@open-northland/sim';
import { expect, it } from 'vitest';
import type { StatChartData } from '../../../src/hud/statistics/chart/stat-chart.js';
import { createFittedChart } from '../../../src/hud/statistics/fitted-chart.js';

const MINUTE = TICKS_PER_MINUTE;
const ADULTS = { id: 'adults', label: 'Adults', values: [4, 5, 6] };
const BORN = { id: 'born', label: 'Born', values: [0, 2, 9] };
const DATA: StatChartData = {
  ticks: [MINUTE, 2 * MINUTE, 3 * MINUTE],
  series: [ADULTS, BORN],
  nowTick: 3 * MINUTE + 1,
  rangeMinutes: null,
};

it('keeps its drawing while only the clock moves, and draws every other change', () => {
  const chart = createFittedChart({ kind: 'line', label: 'People' }, 300, 120);
  document.body.append(chart.element);
  /** Whether `data` was drawn: a drawing replaces what the plot holds. */
  const draws = (data: StatChartData): boolean => {
    const mark = document.createElement('i');
    chart.element.querySelector('svg')?.append(mark);
    chart.update(data);
    return !mark.isConnected;
  };
  chart.update(DATA);
  expect(draws({ ...DATA, nowTick: DATA.nowTick + 1 })).toBe(false);
  const changes: Partial<StatChartData>[] = [
    { rangeMinutes: 1 },
    { markers: [{ tick: 2 * MINUTE, kind: 'peace', label: 'Peace ends' }] },
    { series: [ADULTS, { ...BORN, hidden: true }] },
    { series: [ADULTS, { ...BORN, values: [0, 2, 8] }] },
  ];
  for (const change of changes) {
    chart.update(DATA);
    expect(draws({ ...DATA, ...change }), Object.keys(change).join()).toBe(true);
  }
  chart.dispose();
});
