import { formatMessage, messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { EntryRef } from '@open-northland/world-view/knowledge/model';
import { shownJobName } from '../../../knowledge/entry-blocks.js';
import { wholeText } from '../../../knowledge/entry-format.js';
import {
  type DifferenceGroup,
  type DifferenceSubject,
  type DifferenceValue,
  type HouseMeasure,
  houseDifferences,
  houseVerdict,
  type NationDifference,
  type Verdict,
} from '../../../knowledge/nation-differences/index.js';
import { buildingLink, type Child, fold, goodLink, node, paragraph, textLink } from '../entries/parts.js';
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

/** Whom the rule is about: the holder, then what of his it touches. */
function aboutLine(
  context: KnowledgeContext,
  row: NationDifference,
  { most = row.subjects.length }: RuleTable,
): HTMLElement | null {
  const { holder, subjects } = row;
  const rest = subjects.slice(most);
  const counted = rest.length === 0 ? null : node('span', 'kn-nation-rest', `+${rest.length}`);
  if (counted !== null) counted.title = rest.map((subject) => subject.text).join(', ');
  const about = [
    ...(holder === null
      ? []
      : [node('span', '', subjectLink(context, holder), subjects.length > 0 ? ':' : null)]),
    ...listed([...subjects.slice(0, most).map((subject) => subjectLink(context, subject)), counted]),
  ];
  return about.length === 0 ? null : node('div', 'kn-nation-about', ...about);
}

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

/** Rows that share a lead: it takes a line of its own, and each row says only what sets it apart. */
function ledRows(
  context: KnowledgeContext,
  rows: readonly [NationDifference, ...NationDifference[]],
  table: RuleTable,
): readonly HTMLElement[] {
  const [first] = rows;
  const byThing = THING_GROUPS.has(first.group);
  const notes = new Set(rows.map((row) => table.note?.(row)));
  const shared = !byThing && notes.size === 1 ? table.note?.(first) : undefined;
  const lead = node(
    'th',
    '',
    byThing ? aboutLine(context, first, table) : node('div', '', first.label),
    noteLine(first.basis),
    noteLine(shared),
  );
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
        byThing ? node('div', '', row.label) : aboutLine(context, row, table),
        shared === undefined ? noteLine(table.note?.(row)) : null,
      ),
    ),
  ];
}

/** One group's rules in reading order: those about one weapon, or one rule for several trades, together. */
export function ruleRows(
  context: KnowledgeContext,
  rows: readonly NationDifference[],
  table: RuleTable,
): readonly HTMLElement[] {
  const blocks: [NationDifference, ...NationDifference[]][] = [];
  for (const row of rows) {
    const last = blocks.at(-1);
    if (last !== undefined && leadOf(last[0]) === leadOf(row)) last.push(row);
    else blocks.push([row]);
  }
  return blocks.flatMap((block) => {
    const [row] = block;
    if (block.length > 1 || THING_GROUPS.has(row.group)) return ledRows(context, block, table);
    const rule = node('div', 'kn-nation-rule', row.label);
    return [ruleRow('', row, table, rule, aboutLine(context, row, table), noteLine(table.note?.(row)))];
  });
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

/** What the marks and the standard mean; `rest` says what of the unlisted rules. */
export function legend(rest: string): HTMLElement {
  const text = copy();
  const sign = (verdict: 'better' | 'worse'): HTMLElement =>
    node('span', `kn-nation-${verdict}`, verdictMark(verdict), ` ${text[verdict]}`);
  return node(
    'p',
    'kn-nation-legend',
    sign('better'),
    sign('worse'),
    node('span', '', text.legend, ' ', rest),
  );
}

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

/** The houses `measure` sets apart, folded, one column a nation; `own` picks out one of them. */
export function houseFold(
  context: KnowledgeContext,
  measure: HouseMeasure,
  own?: number,
): HTMLElement | null {
  const { base } = context;
  const rows = houseDifferences(base, measure);
  if (rows.length === 0) return null;
  const text = copy();
  const table = tableOf(
    'kn-nations--compare',
    [node('th', '', text.building), ...base.tribes.map((tribe) => node('th', 'kn-num', tribe.name))],
    rows.map((row) => {
      const house = node('th', '', buildingLink(row.house));
      house.scope = 'row';
      return node(
        'tr',
        '',
        house,
        ...base.tribes.map(({ typeId }) => {
          const amount = row.amounts.get(typeId);
          const value = amount === undefined ? undefined : { amount, text: wholeText(amount) };
          const cell = valueCell(value, houseVerdict(row, measure, typeId));
          if (typeId === own) cell.classList.add('is-own');
          return cell;
        }),
      );
    }),
  );
  const { title, note } = text.houses[measure];
  return fold(formatMessage(title, { count: rows.length }), paragraph(note), table);
}
