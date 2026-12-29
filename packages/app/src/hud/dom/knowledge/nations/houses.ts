import { VIKING } from '@open-northland/content/catalog/buildings';
import type { GoodQuantity } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeBuilding, KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../../../knowledge/base.js';
import { wholeText } from '../../../knowledge/entry-format.js';
import {
  averageHouse,
  billsDiffer,
  type HouseMeasure,
  houseArchers,
  houseBill,
  houseDifferences,
  type NationDifference,
  raisedTowers,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { buildingLink, type Child, fold, foot, goodIconLink, node, section } from '../entries/parts.js';
import { groupRow, plainCell, subjectLink, tableOf, valueCell } from './table.js';

/** A bill in one cell: each good's count beside its picture. */
function billLine(context: KnowledgeContext, bill: readonly GoodQuantity[]): HTMLElement {
  return node(
    'span',
    'kn-nation-bill',
    ...bill.flatMap(({ goodType, amount }) => {
      const good = context.base.goodByType.get(goodType);
      return good === undefined
        ? []
        : [node('span', 'kn-nation-subject', node('b', '', wholeText(amount)), goodIconLink(context, good))];
    }),
  );
}

/** The houses `measure` sets apart, folded, under their average: `nation`'s own beside the Vikings', or
 *  every nation's in a row. */
export function houseFold(
  context: KnowledgeContext,
  measure: HouseMeasure,
  nation?: KnowledgeTribe,
): HTMLElement | null {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const houseOf = ({ holder }: NationDifference): KnowledgeBuilding | undefined =>
    holder?.entry?.kind === 'building' ? base.buildingById.get(holder.entry.id) : undefined;
  /** A cost can weigh the same in raw goods and still be paid in others. */
  const othersPaid = (row: NationDifference, tribe: number): boolean => {
    const bothBuild = row.values.has(tribe) && row.values.has(VIKING);
    const house = measure === 'cost' && bothBuild ? houseOf(row) : undefined;
    return house !== undefined && billsDiffer(house, tribe, VIKING);
  };
  const houses = houseDifferences(base, measure).filter(
    (row) =>
      nation === undefined ||
      ['better', 'worse'].includes(verdictOf(row, nation.typeId)) ||
      othersPaid(row, nation.typeId),
  );
  if (houses.length === 0) return null;
  /** `cell` with the goods under the number, in the table of costs. */
  const billed = (cell: HTMLElement, row: NationDifference, tribe: number): HTMLElement => {
    const house = measure === 'cost' ? houseOf(row) : undefined;
    if (house !== undefined && row.values.has(tribe)) cell.append(billLine(context, houseBill(house, tribe)));
    return cell;
  };
  const rowOf = (className: string, row: NationDifference, name: Child): HTMLElement => {
    const title = node('th', '', name);
    title.scope = 'row';
    const cells =
      nation === undefined
        ? base.tribes.map(({ typeId }) => billed(valueCell(row, typeId, false), row, typeId))
        : [
            billed(plainCell(row.values.get(VIKING)), row, VIKING),
            billed(valueCell(row, nation.typeId), row, nation.typeId),
          ];
    return node('tr', className, title, ...cells);
  };
  // The title names the unit of ground.
  const average = averageHouse(base, measure, measure === 'ground' ? wholeText : undefined);
  const columns =
    nation === undefined ? base.tribes : [...base.tribes.filter(({ typeId }) => typeId === VIKING), nation];
  const table = tableOf(
    nation === undefined ? 'kn-nations--compare' : 'kn-nations--page',
    [node('th', '', text.building), ...columns.map(({ name }) => node('th', 'kn-num', name))],
    [
      ...(average === null ? [] : [rowOf('kn-nation-average', average, text.houses.average)]),
      ...houses.map((row) =>
        rowOf('', row, row.holder === null ? row.label : subjectLink(context, row.holder)),
      ),
    ],
  );
  return fold(text.houses[measure], table, measure === 'cost' ? foot(text.notes.rawCost) : null);
}

/** What the towers each of `nations` raises hold and cost, one row a tower under its nation. */
export function towersTable(
  context: KnowledgeContext,
  nations: readonly KnowledgeTribe[] = context.base.tribes,
): HTMLElement | null {
  const { base } = context;
  const text = messages().knowledge.entry.nation.towers;
  const number = (value: number | null): HTMLElement =>
    node('td', 'kn-num', value === null ? '-' : wholeText(value));
  const rowOf = (tower: KnowledgeBuilding, tribe: number): HTMLElement => {
    const name = node('th', '', buildingLink(tower));
    name.scope = 'row';
    return node(
      'tr',
      'kn-nation-entry',
      name,
      number(houseArchers(tower, tribe)),
      number(tower.shelterCapacity),
      number(buildingHitpoints(tower, tribe)),
      node('td', '', billLine(context, houseBill(tower, tribe))),
    );
  };
  const head = [
    node('th', '', text.tower),
    ...[text.archers, text.shelter, text.health].map((title) => node('th', 'kn-num', title)),
    node('th', '', text.cost),
  ];
  const rows = nations.flatMap(({ name, typeId }) => {
    const towers = raisedTowers(base, typeId);
    if (towers.length === 0) return [];
    return [
      ...(nations.length > 1 ? [groupRow(name, head.length)] : []),
      ...towers.map((tower) => rowOf(tower, typeId)),
    ];
  });
  return rows.length === 0 ? null : tableOf('kn-nations--towers', head, rows);
}

/** {@link towersTable} under its title. */
export function towersSection(
  context: KnowledgeContext,
  nations?: readonly KnowledgeTribe[],
): HTMLElement | null {
  const table = towersTable(context, nations);
  return table === null ? null : section(messages().knowledge.entry.nation.towers.title, table);
}
