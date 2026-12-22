import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { EntryRef, KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../../../knowledge/base.js';
import { shownJobName } from '../../../knowledge/entry-blocks.js';
import { wholeText } from '../../../knowledge/entry-format.js';
import {
  type DifferenceGroup,
  type DifferenceSubject,
  type DifferenceValue,
  housesByHealth,
  type NationDifference,
  type Verdict,
} from '../../../knowledge/nation-differences/index.js';
import { buildingLink, type Child, goodLink, node, textLink } from '../entries/parts.js';
import './nations.css';

/** The groups whose rows are read by the thing they are about, its rules listed under it. */
const THING_GROUPS: ReadonlySet<DifferenceGroup> = new Set(['heroes', 'vehicles', 'weapons']);

const VERDICT_MARK: Readonly<Record<Verdict, string>> = { better: '▲', other: '', same: '', worse: '▼' };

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

interface RuleCell {
  /** The row over this one: what both lead with is only said aloud in this one. */
  readonly above?: NationDifference | undefined;
  /** How many subjects are listed; the rest are counted, and named on hover. */
  readonly most?: number;
  readonly note?: string | undefined;
}

const leadOf = ({ group, label, subjects }: NationDifference): string =>
  THING_GROUPS.has(group) ? subjects.map((subject) => subject.text).join() : label;

/** The rule and whom it is about, the one the group is read by first. */
export function ruleCell(
  context: KnowledgeContext,
  row: NationDifference,
  { above, most = row.subjects.length, note = '' }: RuleCell = {},
): HTMLElement {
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
  const byThing = THING_GROUPS.has(row.group) && about.length > 0;
  const rule = node('div', byThing ? 'kn-nation-under' : 'kn-nation-rule', row.label);
  const whom =
    about.length === 0 ? null : node('div', `kn-nation-about${byThing ? ' is-lead' : ''}`, ...about);
  const [lead, under] = byThing ? [whom, rule] : [rule, whom];
  if (above !== undefined && leadOf(above) === leadOf(row)) lead?.classList.add('on-sr');
  const cell = node('th', '', lead, under, note === '' ? null : node('p', 'kn-nation-note', note));
  cell.scope = 'row';
  return cell;
}

/** A nation's value: marked, coloured and said aloud by how it compares with the standard. */
export function valueCell(value: DifferenceValue | undefined, verdict: Verdict): HTMLElement {
  if (value === undefined) return node('td', 'kn-num kn-nation-same', '-');
  const text = copy();
  const said = verdict === 'better' ? text.better : verdict === 'worse' ? text.worse : null;
  return node(
    'td',
    `kn-num kn-nation-${verdict}`,
    value.text,
    value.change === undefined ? null : node('small', '', ` (${value.change})`),
    said === null
      ? null
      : node('span', 'kn-nation-mark', ` ${VERDICT_MARK[verdict]}`, node('span', 'on-sr', said)),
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

export function legend(): HTMLElement {
  const text = copy();
  const sign = (verdict: 'better' | 'worse'): HTMLElement =>
    node('span', `kn-nation-${verdict}`, `${VERDICT_MARK[verdict]} ${text[verdict]}`);
  return node('p', 'kn-foot', sign('better'), ' · ', sign('worse'), '. ', text.legend);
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

/** Each house whose hit points differ, one column a nation; `own` picks out one of them. */
export function healthTable(context: KnowledgeContext, own?: number): HTMLElement {
  const { base } = context;
  const mark = ({ typeId }: KnowledgeTribe): string => (typeId === own ? ' is-own' : '');
  return tableOf(
    'kn-nations--compare',
    [
      node('th', '', messages().knowledge.entry.nation.rule),
      ...base.tribes.map((tribe) => node('th', `kn-num${mark(tribe)}`, tribe.name)),
    ],
    housesByHealth(base).map((house) =>
      node(
        'tr',
        '',
        node('th', '', buildingLink(house)),
        ...base.tribes.map((tribe) => {
          const pool = buildingHitpoints(house, tribe.typeId);
          return node('td', `kn-num${mark(tribe)}`, pool === null ? '-' : wholeText(pool));
        }),
      ),
    ),
  );
}
