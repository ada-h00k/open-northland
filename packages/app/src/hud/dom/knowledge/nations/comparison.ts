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
import { scopedEntries } from '../../../knowledge/nations.js';
import { node } from '../entries/parts.js';
import { nationTagline } from './page.js';
import { entryLink, groupRow, houseFold, legend, ruleRows, tableOf, valueCell } from './table.js';

const NO_CHANGE = '·';
const HAS = '✓';
const HAS_NOT = '-';
/** The subjects a row lists before it only counts the rest; the nation's page lists all. */
const SUBJECTS_SHOWN = 3;

function nationCard(context: KnowledgeContext, tribe: KnowledgeTribe): HTMLElement {
  const card = button('kn-nation-card');
  card.dataset.go = `tribe:${tribe.typeId}`;
  card.append(
    tribeEmblem(tribe.typeId, 'kn-nation-emblem'),
    node('b', '', tribe.name),
    node('small', '', nationTagline(context, tribe.typeId)),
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
function exclusiveRows(context: KnowledgeContext): readonly HTMLElement[] {
  const text = messages().knowledge.entry.nation;
  const mark = (className: string, sign: string, said: string): HTMLElement =>
    node('td', `kn-num ${className}`, sign, node('span', 'on-sr', said));
  return scopedEntries(context.base).map(({ ref, nations }) => {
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
          : mark('kn-nation-same', HAS_NOT, text.hasNot),
      ),
    );
  });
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
  const exclusives = exclusiveRows(context);
  return node(
    'div',
    'kn-block',
    node('div', 'kn-nation-cards', ...base.tribes.map((tribe) => nationCard(context, tribe))),
    legend(text.restForAll),
    tableOf('kn-nations--compare', head, [
      ...body,
      ...(exclusives.length === 0
        ? []
        : [
            groupRow(`${text.exclusives} (${HAS} ${text.has}, ${HAS_NOT} ${text.hasNot})`, columns),
            ...exclusives,
          ]),
    ]),
    houseFold(context, 'health'),
    houseFold(context, 'ground'),
  );
}
