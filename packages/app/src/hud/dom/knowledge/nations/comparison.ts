import { messages } from '@open-northland/i18n';
import { button, setReadout } from '@open-northland/ui/parts/dom';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import {
  DIFFERENCE_GROUPS,
  type NationDifference,
  nationDifferences,
} from '../../../knowledge/nation-differences/index.js';
import { newGoods, type ScopedEntry, scopedChains } from '../../../knowledge/nations.js';
import { node } from '../entries/parts.js';
import { goodEffects } from './effects.js';
import { houseFold } from './houses.js';
import { nationDomains } from './page.js';
import { entryLink, groupRow, ruleRows, tableOf, valueCell } from './table.js';

const HAS = '✓';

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

/** The goods the nations' crafts added, then what else some of them go without. */
function uniqueRows(context: KnowledgeContext, columns: number): readonly HTMLElement[] {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const mark = (className: string, sign: string, said: string): HTMLElement =>
    node('td', `kn-num ${className}`, sign, node('span', 'on-sr', said));
  const rowOf = ({ ref, nations }: ScopedEntry): HTMLElement => {
    const link = entryLink(context, ref);
    const good = ref.kind === 'good' ? base.goodById.get(ref.id) : undefined;
    if (link !== null && good !== undefined) setReadout(link, link.textContent, goodEffects(base, good));
    const name = node('th', '', link);
    name.scope = 'row';
    return node(
      'tr',
      'kn-nation-entry',
      name,
      ...base.tribes.map((tribe) =>
        nations.includes(tribe)
          ? mark('kn-nation-has', HAS, text.has)
          : mark('kn-nation-same', '', text.hasNot),
      ),
    );
  };
  const titled = (title: string, entries: readonly ScopedEntry[]): readonly HTMLElement[] =>
    entries.length === 0 ? [] : [groupRow(title, columns), ...entries.map(rowOf)];
  return [...titled(text.unique.goods, newGoods(base)), ...titled(text.unique.rest, scopedChains(base))];
}

/** Every rule the nations do not share, one column a nation. */
export function nationsBlock(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const columns = base.tribes.length + 1;
  const table = {
    columns,
    compact: true,
    cells: (row: NationDifference) => base.tribes.map(({ typeId }) => valueCell(row, typeId)),
  };
  const rows = nationDifferences(base);
  const body = DIFFERENCE_GROUPS.flatMap((group) => {
    const held = rows.filter((row) => row.group === group);
    return held.length === 0
      ? []
      : [groupRow(text.groups[group], columns), ...ruleRows(context, held, table)];
  });
  const head = [node('th', '', text.rule), ...base.tribes.map((tribe) => headLink(tribe))];
  return node(
    'div',
    'kn-block',
    node('div', 'kn-nation-cards', ...base.tribes.map((tribe) => nationCard(context, tribe))),
    tableOf('kn-nations--compare', head, [...body, ...uniqueRows(context, columns)]),
    houseFold(context, 'ground'),
    houseFold(context, 'health'),
  );
}
