import { messages } from '@open-northland/i18n';
import { button } from '@open-northland/ui/parts/dom';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import {
  DIFFERENCE_GROUPS,
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { type ScopedEntry, scopedEntries } from '../../../knowledge/nations.js';
import { node } from '../entries/parts.js';
import { nationDomains } from './page.js';
import { entryLink, groupRow, houseFold, ruleRows, tableOf, valueCell } from './table.js';

const NO_CHANGE = '·';
const HAS = '✓';
/** The subjects a row lists before it only counts the rest; the nation's page lists all. */
const SUBJECTS_SHOWN = 3;

function nationCard(context: KnowledgeContext, tribe: KnowledgeTribe): HTMLElement {
  const card = button('kn-nation-card');
  card.dataset.go = `tribe:${tribe.typeId}`;
  card.append(
    tribeEmblem(tribe.typeId, 'kn-nation-emblem'),
    node('b', '', tribe.name),
    node('small', '', nationDomains(context, tribe.typeId)),
  );
  return card;
}

function headLink(tribe: KnowledgeTribe): HTMLElement {
  const link = button('kn-link');
  link.dataset.go = `tribe:${tribe.typeId}`;
  link.append(node('span', '', tribe.name));
  return node('th', 'kn-num', link);
}

/** The goods, vehicles, houses and trades some nations go without. */
function uniqueRows(context: KnowledgeContext, columns: number): readonly HTMLElement[] {
  const text = messages().knowledge.entry.nation;
  const titled = (title: string, rows: readonly HTMLElement[]): readonly HTMLElement[] =>
    rows.length === 0 ? [] : [groupRow(title, columns), ...rows];
  const mark = (className: string, sign: string, said: string): HTMLElement =>
    node('td', `kn-num ${className}`, sign, node('span', 'on-sr', said));
  const rowOf = ({ ref, nations }: ScopedEntry): HTMLElement => {
    const name = node('th', '', entryLink(context, ref));
    name.scope = 'row';
    return node(
      'tr',
      '',
      name,
      node('td', ''),
      ...context.base.tribes.map((tribe) =>
        nations.includes(tribe)
          ? mark('kn-nation-has', HAS, text.has)
          : mark('kn-nation-same', '', text.hasNot),
      ),
    );
  };
  const entries = scopedEntries(context.base);
  const [goods, rest] = [true, false].map((good) =>
    entries.filter(({ ref }) => (ref.kind === 'good') === good).map(rowOf),
  );
  return [...titled(text.unique.goods, goods ?? []), ...titled(text.unique.rest, rest ?? [])];
}

/** Every rule the nations do not share, one column a nation; a nation on the standard shows a dot. */
export function nationsBlock(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const columns = base.tribes.length + 2;
  const table = {
    columns,
    most: SUBJECTS_SHOWN,
    cells: (row: NationDifference) => [
      node('td', 'kn-num', row.standard.text),
      ...base.tribes.map(({ typeId }) => {
        const verdict = verdictOf(row, typeId);
        return verdict === 'same'
          ? node('td', 'kn-num kn-nation-same', NO_CHANGE)
          : valueCell(row.values.get(typeId), verdict);
      }),
    ],
  };
  const rows = nationDifferences(base);
  const body = DIFFERENCE_GROUPS.flatMap((group) => {
    const held = rows.filter((row) => row.group === group);
    return held.length === 0
      ? []
      : [groupRow(text.groups[group], columns), ...ruleRows(context, held, table)];
  });
  const head = [
    node('th', '', text.rule),
    node('th', 'kn-num', text.standard),
    ...base.tribes.map((tribe) => headLink(tribe)),
  ];
  return node(
    'div',
    'kn-block',
    node('div', 'kn-nation-cards', ...base.tribes.map((tribe) => nationCard(context, tribe))),
    tableOf('kn-nations--compare', head, [...body, ...uniqueRows(context, columns)]),
    houseFold(context, 'ground'),
    houseFold(context, 'health'),
  );
}
