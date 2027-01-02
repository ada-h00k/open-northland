import { messages } from '@open-northland/i18n';
import { setTip } from '@open-northland/ui/parts/dom';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { EntryRef, KnowledgeGood } from '@open-northland/world-view/knowledge/model';
import { shownJobName } from '../../../knowledge/entry-blocks.js';
import {
  DIFFERENCE_GROUPS,
  type DifferenceGroup,
  type DifferenceSubject,
  type DifferenceValue,
  type NationDifference,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { houseMechanic } from '../../../knowledge/nation-mechanics.js';
import { type Child, goodIconLink, goodLink, node, textLink } from '../entries/parts.js';
import './nations.css';

/** The groups whose rows are read by the thing they are about, its rules listed under it. */
const THING_GROUPS: ReadonlySet<DifferenceGroup> = new Set(['vehicles', 'weapons']);

const VERDICT_MARK = { better: '+', worse: '−' } as const;
/** What stands for a value that adds nothing. */
const NOTHING = '·';
/** The trades a compact row names beside their holder; more of them move to the holder's tip. */
const TRADES_NAMED = 3;

const copy = () => messages().knowledge.entry.nation;

export function subjectLink(context: KnowledgeContext, { entry, text }: DifferenceSubject): Child {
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
  /** Several goods stand as icons alone, and a long list of trades gives way to its holder. */
  readonly compact?: boolean;
  readonly note?: (row: NationDifference) => string | undefined;
  readonly folded?: (row: NationDifference) => HTMLElement | null;
}

const subjectNames = ({ subjects }: NationDifference): string =>
  subjects.map((subject) => subject.text).join(', ');

const leadOf = (row: NationDifference): string =>
  THING_GROUPS.has(row.group) ? subjectNames(row) : row.label;

/** The goods `subjects` name; null when any of them is another thing. */
function goodsOf(
  { base }: KnowledgeContext,
  subjects: readonly DifferenceSubject[],
): readonly KnowledgeGood[] | null {
  const goods = subjects.flatMap(({ entry }) =>
    entry?.kind === 'good' ? (base.goodById.get(entry.id) ?? []) : [],
  );
  return goods.length === subjects.length ? goods : null;
}

/** Whom the rule is about: the holder, with what of theirs it touches in brackets, or those things alone. */
function aboutItems(
  context: KnowledgeContext,
  { holder, subjects }: NationDifference,
  compact = false,
): readonly HTMLElement[] {
  const held = holder === null ? [] : [node('span', 'kn-nation-subject', subjectLink(context, holder))];
  if (compact && subjects.length > 1) {
    const goods = goodsOf(context, subjects);
    if (goods !== null) return [...held, ...goods.map((good) => goodIconLink(context, good))];
    const [whole] = held;
    if (whole !== undefined && subjects.length > TRADES_NAMED) {
      setTip(whole, subjects.map((subject) => subject.text).join(', '));
      return held;
    }
  }
  const items = listed(subjects.map((subject) => subjectLink(context, subject)));
  if (holder !== null) {
    items.at(0)?.prepend('(');
    items.at(-1)?.append(')');
  }
  return [...held, ...items];
}

const aboutLine = (...items: readonly Child[]): HTMLElement => node('div', 'kn-nation-about', ...items);

/** `items` in bold, over or before what they lead to. */
const leadLine = (...items: readonly Child[]): HTMLElement =>
  node('span', 'kn-nation-rule kn-nation-about', ...items);

const noteLine = (note: string | null | undefined): HTMLElement | null =>
  note == null || note === '' ? null : node('p', 'kn-nation-note', note);

/** The note every one of `rows` carries, which their lead tells once. */
function sharedNote(rows: readonly NationDifference[], table: RuleTable): string | undefined {
  const [note, ...others] = new Set(rows.map((row) => table.note?.(row)));
  return others.length === 0 ? note : undefined;
}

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

const ruleLabel = ({ article, label }: NationDifference): Child =>
  article === null ? label : node('span', '', textLink(`article:${article}`, label));

/** What the rows under one lead share: the rule, or the thing its rules are about. */
const leadItems = (context: KnowledgeContext, row: NationDifference): readonly Child[] =>
  THING_GROUPS.has(row.group) ? aboutItems(context, row) : [ruleLabel(row)];

/** What sets a row apart from the others under its lead. */
const ownItems = (context: KnowledgeContext, row: NationDifference, table: RuleTable): readonly Child[] =>
  THING_GROUPS.has(row.group) ? [ruleLabel(row)] : aboutItems(context, row, table.compact);

/** Rows that share a lead: it takes a line of its own, and each row says only what sets it apart. */
function ledRows(
  context: KnowledgeContext,
  rows: readonly [NationDifference, ...NationDifference[]],
  table: RuleTable,
): readonly HTMLElement[] {
  const [first] = rows;
  const shared = sharedNote(rows, table);
  const lead = node(
    'th',
    '',
    leadLine(...leadItems(context, first)),
    noteLine(first.gloss),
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
        aboutLine(...ownItems(context, row, table)),
        shared === undefined ? noteLine(table.note?.(row)) : null,
      ),
    ),
  ];
}

/** A rule on its own: the lead and what it is about in one line. */
function loneRow(context: KnowledgeContext, row: NationDifference, table: RuleTable): HTMLElement {
  const own = ownItems(context, row, table);
  const lead = leadLine(...leadItems(context, row));
  if (own.length > 0) (lead.lastElementChild ?? lead).append(':');
  return ruleRow('', row, table, aboutLine(lead, ...own), noteLine(row.gloss), noteLine(table.note?.(row)));
}

/** One group's rules in reading order, those with one lead gathered where the first of them stands. */
function ruleRows(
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

/** A value with no say in which way it leans. */
export const plainCell = (value: DifferenceValue | undefined): HTMLElement =>
  node('td', 'kn-num kn-nation-same', value === undefined ? '-' : value.text || NOTHING);

/** A nation's value: marked, coloured and said aloud where it leaves the standard. */
export function valueCell(
  context: KnowledgeContext,
  row: NationDifference,
  tribe: number,
  change = true,
): HTMLElement {
  const value = row.values.get(tribe);
  const verdict = verdictOf(row, tribe);
  if (value === undefined || verdict === 'same') return plainCell(value);
  const unit = value.unit === undefined ? undefined : context.base.goodByType.get(value.unit);
  return node(
    'td',
    `kn-num kn-nation-${verdict}`,
    value.text,
    unit === undefined ? null : node('span', 'kn-nation-unit', goodIconLink(context, unit)),
    value.change === undefined || !change ? null : node('small', '', ` (${value.change})`),
    ...(verdict === 'other' ? [] : [verdictMark(verdict), node('span', 'on-sr', copy()[verdict])]),
    value.extra === undefined ? null : node('p', 'kn-nation-note', value.extra),
  );
}

export function groupRow(title: string, columns: number): HTMLElement {
  const cell = node('th', '', title);
  cell.colSpan = columns;
  cell.scope = 'rowgroup';
  return node('tr', 'kn-table__group', cell);
}

/** `rows` in reading order, each group that holds any under its title. */
export function groupedRows(
  context: KnowledgeContext,
  rows: readonly NationDifference[],
  table: RuleTable,
): readonly HTMLElement[] {
  return DIFFERENCE_GROUPS.flatMap((group) => {
    const held = rows.filter((row) => row.group === group);
    return held.length === 0
      ? []
      : [groupRow(copy().groups[group], table.columns), ...ruleRows(context, held, table)];
  });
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

/** `how it works` beside a house with an article of its own; null for any other entry. */
export function mechanicLink({ base, tribe }: KnowledgeContext, { kind, id }: EntryRef): HTMLElement | null {
  const house = kind === 'building' ? base.buildingById.get(id) : undefined;
  const article = house === undefined ? null : houseMechanic(base, house, tribe());
  return article === null
    ? null
    : node('span', 'kn-nation-how', textLink(`article:${article}`, copy().howItWorks));
}

/** An entry's own link, a herd under the trade it brings; null for one the window does not show. */
export function entryLink(context: KnowledgeContext, { kind, id }: EntryRef): HTMLElement | null {
  const { base } = context;
  if (kind === 'good') {
    const good = base.goodById.get(id);
    const names: Readonly<Record<string, string | undefined>> = copy().unique.names;
    return good === undefined ? null : goodLink(context, good, undefined, names[id]);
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
