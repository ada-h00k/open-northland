import { VIKING } from '@open-northland/content/catalog/buildings';
import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { EntryRef, KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { shownJobName } from '../../../knowledge/entry-blocks.js';
import {
  type DifferenceGroup,
  type DifferenceSubject,
  type DifferenceValue,
  type HouseMeasure,
  houseDifferences,
  type NationDifference,
  type Verdict,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { type Child, fold, goodLink, node, textLink } from '../entries/parts.js';
import './nations.css';

/** The groups whose rows are read by the thing they are about, its rules listed under it. */
const THING_GROUPS: ReadonlySet<DifferenceGroup> = new Set(['heroes', 'vehicles', 'weapons']);

const VERDICT_MARK = { better: '+', worse: '−' } as const;

const copy = () => messages().knowledge.entry.nation;

function subjectLink(context: KnowledgeContext, { entry, text }: DifferenceSubject): Child {
  if (entry === null) return text;
  const good = entry.kind === 'good' ? context.base.goodById.get(entry.id) : undefined;
  return good === undefined ? textLink(`${entry.kind}:${entry.id}`, text) : goodLink(context, good);
}

/** `items` with commas between them. */
const listed = (all: readonly Child[]): readonly HTMLElement[] => {
  const items = all.filter((item) => item !== null);
  return items.map((item, index) =>
    node('span', 'kn-nation-subject', item, index < items.length - 1 ? ',' : null),
  );
};

/** What a table puts beside the rule and the things it is about. */
export interface RuleTable {
  readonly columns: number;
  readonly cells: (row: NationDifference) => readonly HTMLElement[];
  /** How many subjects are listed; the rest are counted, and named on hover. */
  readonly most?: number;
  readonly note?: (row: NationDifference) => string | undefined;
  readonly folded?: (row: NationDifference) => HTMLElement | null;
}

const subjectNames = ({ subjects }: NationDifference): string =>
  subjects.map((subject) => subject.text).join(', ');

const leadOf = (row: NationDifference): string =>
  THING_GROUPS.has(row.group) ? subjectNames(row) : row.label;

/** Whom the rule is about: the holder, with what of his it touches in brackets, or those things alone. */
function aboutItems(
  context: KnowledgeContext,
  { holder, subjects }: NationDifference,
  { most = subjects.length }: RuleTable,
): readonly HTMLElement[] {
  const rest = subjects.slice(most);
  const counted = rest.length === 0 ? null : node('span', 'kn-nation-rest', `+${rest.length}`);
  if (counted !== null) counted.title = rest.map((subject) => subject.text).join(', ');
  const items = listed([...subjects.slice(0, most).map((subject) => subjectLink(context, subject)), counted]);
  if (holder === null) return items;
  items.at(0)?.prepend('(');
  items.at(-1)?.append(')');
  return [node('span', 'kn-nation-subject', subjectLink(context, holder)), ...items];
}

const aboutLine = (...items: readonly Child[]): HTMLElement => node('div', 'kn-nation-about', ...items);

/** `items` in bold, over or before what they lead to. */
const leadLine = (...items: readonly Child[]): HTMLElement =>
  node('span', 'kn-nation-rule kn-nation-about', ...items);

const noteLine = (note: string | null | undefined): HTMLElement | null =>
  note == null || note === '' ? null : node('p', 'kn-nation-note', note);

function ruleRow(
  className: string,
  row: NationDifference,
  table: RuleTable,
  ...lead: readonly Child[]
): HTMLElement {
  const cell = node('th', '', ...lead, table.folded?.(row) ?? null);
  cell.scope = 'row';
  return node('tr', className, cell, ...table.cells(row));
}

/** What the rows under one lead share: the rule, or the thing its rules are about. */
const leadItems = (context: KnowledgeContext, row: NationDifference, table: RuleTable): readonly Child[] =>
  THING_GROUPS.has(row.group) ? aboutItems(context, row, table) : [row.label];

/** What sets a row apart from the others under its lead. */
const ownItems = (context: KnowledgeContext, row: NationDifference, table: RuleTable): readonly Child[] =>
  THING_GROUPS.has(row.group) ? [row.label] : aboutItems(context, row, table);

/** Rows that share a lead: it takes a line of its own, and each row says only what sets it apart. */
function ledRows(
  context: KnowledgeContext,
  rows: readonly [NationDifference, ...NationDifference[]],
  table: RuleTable,
): readonly HTMLElement[] {
  const [first] = rows;
  const lead = node('th', '', leadLine(...leadItems(context, first, table)), noteLine(first.basis));
  lead.colSpan = table.columns;
  lead.scope = 'rowgroup';
  return [
    node('tr', 'kn-nation-lead', lead),
    ...rows.map((row) =>
      ruleRow(
        'kn-nation-led',
        row,
        table,
        node('span', 'on-sr', `${leadOf(row)}: `),
        aboutLine(...ownItems(context, row, table)),
        noteLine(table.note?.(row)),
      ),
    ),
  ];
}

/** A rule on its own: the lead and what it is about in one line. */
function loneRow(context: KnowledgeContext, row: NationDifference, table: RuleTable): HTMLElement {
  const own = ownItems(context, row, table);
  const lead = leadLine(...leadItems(context, row, table));
  if (own.length > 0) (lead.lastElementChild ?? lead).append(':');
  return ruleRow('', row, table, aboutLine(lead, ...own), noteLine(row.basis), noteLine(table.note?.(row)));
}

/** One group's rules in reading order, those with one lead gathered where the first of them stands. */
export function ruleRows(
  context: KnowledgeContext,
  rows: readonly NationDifference[],
  table: RuleTable,
): readonly HTMLElement[] {
  const blocks = new Map<string, [NationDifference, ...NationDifference[]]>();
  for (const row of rows) {
    const block = blocks.get(leadOf(row));
    if (block === undefined) blocks.set(leadOf(row), [row]);
    else block.push(row);
  }
  return [...blocks.values()].flatMap((block) =>
    block.length > 1 ? ledRows(context, block, table) : [loneRow(context, block[0], table)],
  );
}

const verdictMark = (verdict: 'better' | 'worse'): HTMLElement =>
  node('span', `kn-nation-mark kn-nation-mark--${verdict}`, VERDICT_MARK[verdict]);

/** A nation's value: marked, coloured and said aloud by how it compares with the standard. */
export function valueCell(value: DifferenceValue | undefined, verdict: Verdict): HTMLElement {
  if (value === undefined) return node('td', 'kn-num kn-nation-same', '-');
  const marked = verdict === 'better' || verdict === 'worse';
  return node(
    'td',
    `kn-num kn-nation-${verdict}`,
    value.text,
    value.change === undefined ? null : node('small', '', ` (${value.change})`),
    ...(marked ? [verdictMark(verdict), node('span', 'on-sr', copy()[verdict])] : []),
  );
}

export function groupRow(title: string, columns: number): HTMLElement {
  const cell = node('th', '', title);
  cell.colSpan = columns;
  cell.scope = 'rowgroup';
  return node('tr', 'kn-table__group', cell);
}

export const tableOf = (
  className: string,
  head: readonly HTMLElement[],
  rows: readonly HTMLElement[],
): HTMLElement =>
  node(
    'table',
    `kn-table kn-nations ${className}`,
    node('thead', '', node('tr', '', ...head)),
    node('tbody', '', ...rows),
  );

/** An entry's own link; null for one the window does not show. */
export function entryLink(context: KnowledgeContext, { kind, id }: EntryRef): HTMLElement | null {
  const { base } = context;
  if (kind === 'good') {
    const good = base.goodById.get(id);
    return good === undefined ? null : goodLink(context, good);
  }
  if (kind === 'vehicle') {
    const vehicle = base.vehicles.find((row) => row.id === id);
    return vehicle === undefined ? null : textLink(`vehicle:${id}`, vehicle.name);
  }
  if (kind === 'building') {
    const house = base.buildingById.get(id);
    return house === undefined ? null : textLink(`building:${id}`, house.name);
  }
  const job = kind === 'job' ? base.jobById.get(id) : undefined;
  return job === undefined ? null : textLink(`job:${id}`, shownJobName(job));
}

/** The houses `measure` sets apart, folded: a nation's own against the Vikings', or every nation's in a row. */
export function houseFold(
  context: KnowledgeContext,
  measure: HouseMeasure,
  nation?: KnowledgeTribe,
): HTMLElement | null {
  const { tribes } = context.base;
  const text = copy();
  const rows = houseDifferences(context.base, measure);
  const shown =
    nation === undefined
      ? rows
      : rows.filter((row) => ['better', 'worse'].includes(verdictOf(row, nation.typeId)));
  if (shown.length === 0) return null;
  const cellsOf = (row: NationDifference): readonly HTMLElement[] => {
    if (nation !== undefined) {
      const own = row.values.get(nation.typeId);
      return [
        node('td', 'kn-num kn-nation-same', row.standard.text),
        valueCell(own, verdictOf(row, nation.typeId)),
      ];
    }
    return tribes.map(({ typeId }) => {
      const value = row.values.get(typeId);
      const bare = value === undefined ? undefined : { amount: value.amount, text: value.text };
      return valueCell(bare, verdictOf(row, typeId));
    });
  };
  const columns =
    nation === undefined ? tribes : tribes.filter(({ typeId }) => typeId === VIKING).concat(nation);
  const table = tableOf(
    nation === undefined ? 'kn-nations--compare' : 'kn-nations--page',
    [node('th', '', text.building), ...columns.map((tribe) => node('th', 'kn-num', tribe.name))],
    shown.map((row) => {
      const house = node('th', '', row.holder === null ? row.label : subjectLink(context, row.holder));
      house.scope = 'row';
      return node('tr', '', house, ...cellsOf(row));
    }),
  );
  return fold(text.houses[measure], table);
}
