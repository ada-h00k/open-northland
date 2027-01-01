import { compareLabels, messages } from '@open-northland/i18n';
import { button, setReadout, setTip } from '@open-northland/ui/parts/dom';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import {
  DIFFERENCE_GROUPS,
  type NationDifference,
  nationDifferences,
} from '../../../knowledge/nation-differences/index.js';
import { nationGoods, type ScopedEntry, scopedWorks } from '../../../knowledge/nations.js';
import { node } from '../entries/parts.js';
import { goodEffects } from './effects.js';
import { houseFold, towersSection } from './houses.js';
import { nationDomains } from './page.js';
import { entryLink, groupRow, mechanicLink, ruleRows, tableOf, valueCell } from './table.js';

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

/** The goods that tell the nations apart, then the houses, trades and vehicles that do, by name. */
function uniqueRows(context: KnowledgeContext, columns: number): readonly HTMLElement[] {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const mark = (className: string, sign: string, said: string): HTMLElement =>
    node('td', `kn-num ${className}`, sign, node('span', 'on-sr', said));
  const rowOf = ({ ref, nations }: ScopedEntry): HTMLElement => {
    const link = entryLink(context, ref);
    const good = ref.kind === 'good' ? base.goodById.get(ref.id) : undefined;
    if (link !== null && good !== undefined) setReadout(link, link.textContent, goodEffects(base, good));
    const name = node('th', '', link, mechanicLink(context, ref));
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
  const compare = compareLabels();
  const nameOf = ({ ref }: ScopedEntry): string => entryLink(context, ref)?.textContent ?? '';
  const works = scopedWorks(base)
    .map((entry) => ({ entry, name: nameOf(entry) }))
    .sort((a, b) => compare(a.name, b.name))
    .map(({ entry }) => entry);
  return [...titled(text.unique.goods, nationGoods(base)), ...titled(text.unique.works, works)];
}

/** A nation's value with what its own page notes under the row as the tip. */
function notedCell(context: KnowledgeContext, row: NationDifference, tribe: number): HTMLElement {
  const cell = valueCell(context, row, tribe);
  setTip(cell, row.notes.get(tribe) ?? '');
  return cell;
}

/** Every rule the nations do not share, one column a nation. */
export function nationsBlock(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const columns = base.tribes.length + 1;
  const table = {
    columns,
    compact: true,
    cells: (row: NationDifference) => base.tribes.map(({ typeId }) => notedCell(context, row, typeId)),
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
    towersSection(context),
    houseFold(context, 'cost'),
    houseFold(context, 'health'),
    houseFold(context, 'ground'),
  );
}
