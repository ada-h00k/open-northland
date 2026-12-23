// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { createTableGrid, type TableGrid } from '../../src/parts/table-grid.js';

interface Line {
  readonly key: string;
  readonly count: number;
  /** The key of the group line a member line stays under. */
  readonly group?: string;
}

function mount(empty?: string): TableGrid<Line, string> {
  const grid = createTableGrid<Line, string>({
    label: 'Lines',
    columns: [
      { id: 'key', label: 'Key', track: '1fr', text: (line) => line.key },
      {
        id: 'count',
        label: 'Count',
        track: '64px',
        numeric: true,
        opensDescending: true,
        text: (line) => String(line.count),
        compare: (a, b) => a.count - b.count,
      },
    ],
    keyOf: (line) => line.key,
    sort: { column: 'count', descending: true },
    under: (line) => line.group ?? null,
    ...(empty === undefined ? {} : { empty }),
  });
  document.body.append(grid.element);
  return grid;
}

const keys = (grid: TableGrid<Line, string>): string[] =>
  [...grid.element.querySelectorAll('.on-grid__row')].map(
    (row) => row.querySelector('.on-grid__td')?.textContent ?? '',
  );

afterEach(() => document.body.replaceChildren());

describe('table grid', () => {
  it('keeps its row order while figures change, and sorts again on a head press or a thaw', () => {
    const grid = mount();
    grid.update([
      { key: 'axe', count: 1 },
      { key: 'bow', count: 5 },
    ]);
    expect(keys(grid)).toEqual(['bow', 'axe']);
    const grown = [
      { key: 'axe', count: 9 },
      { key: 'bow', count: 5 },
    ];
    grid.update(grown);
    expect(keys(grid)).toEqual(['bow', 'axe']);
    grid.thaw();
    grid.update(grown);
    expect(keys(grid)).toEqual(['axe', 'bow']);
    grid.element.querySelector<HTMLElement>('button.on-grid__th')?.click();
    expect(keys(grid)).toEqual(['bow', 'axe']);
    expect(grid.sort()).toEqual({ column: 'count', descending: false });
  });

  it('brings a row into view by scrolling with the figures given while it was out of view', () => {
    const LINES = 200;
    const ROW_PX = 28;
    const VIEW_PX = 10 * ROW_PX;
    const linesOf = (more: number): Line[] =>
      Array.from({ length: LINES }, (_, at) => ({ key: `line ${at}`, count: LINES - at + more }));
    const grid = mount();
    Object.defineProperty(grid.element, 'clientHeight', { value: VIEW_PX });
    const scrollTo = (px: number): void => {
      grid.element.scrollTop = px;
      grid.element.dispatchEvent(new Event('scroll'));
    };
    const lastRow = (): string | null | undefined =>
      [...grid.element.querySelectorAll('.on-grid__row')].at(-1)?.textContent;
    const bottom = LINES * ROW_PX - VIEW_PX;
    grid.update(linesOf(0));
    scrollTo(bottom);
    expect(lastRow()).toBe(`line ${LINES - 1}1`);
    scrollTo(0);
    expect(keys(grid)).not.toContain(`line ${LINES - 1}`);
    grid.update(linesOf(1));
    scrollTo(bottom);
    expect(lastRow()).toBe(`line ${LINES - 1}2`);
  });

  it('leaves the rows that keep their place in the document while others come, go and swap', async () => {
    const grid = mount('Nothing');
    const lines = (...names: string[]): Line[] => names.map((key, at) => ({ key, count: names.length - at }));
    grid.update(lines('axe', 'bow', 'club', 'dirk', 'spear'));
    const taken: string[] = [];
    const watch = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.removedNodes) taken.push(node.textContent ?? '');
    });
    watch.observe(grid.element, { childList: true });
    grid.thaw();
    grid.update(lines('bow', 'axe', 'club', 'sling', 'spear'));
    await Promise.resolve();
    watch.disconnect();
    expect(keys(grid)).toEqual(['bow', 'axe', 'club', 'sling', 'spear']);
    expect(taken.map((text) => text.replace(/\d+$/, '')).sort()).toEqual(['bow', 'dirk']);
    grid.update([]);
    expect(keys(grid)).toEqual([]);
    expect(grid.element.lastElementChild?.textContent).toBe('Nothing');
  });

  it('puts a member that appears right under its group, not at the end', () => {
    const grid = mount();
    const groups = [
      { key: 'bow', count: 5 },
      { key: 'axe', count: 1 },
    ];
    grid.update(groups);
    grid.update([...groups, { key: 'bow in mail', count: 5, group: 'bow' }]);
    expect(keys(grid)).toEqual(['bow', 'bow in mail', 'axe']);
  });
});
