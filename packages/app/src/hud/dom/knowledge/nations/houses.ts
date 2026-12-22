import { VIKING } from '@open-northland/content/catalog/buildings';
import { messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { wholeText } from '../../../knowledge/entry-format.js';
import {
  averageHouse,
  type HouseMeasure,
  houseDifferences,
  type NationDifference,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { type Child, fold, node } from '../entries/parts.js';
import { plainCell, subjectLink, tableOf, valueCell } from './table.js';

/** The houses `measure` sets apart, folded, under their average: `nation`'s own beside the Vikings', or
 *  every nation's in a row. */
export function houseFold(
  context: KnowledgeContext,
  measure: HouseMeasure,
  nation?: KnowledgeTribe,
): HTMLElement | null {
  const { base } = context;
  const text = messages().knowledge.entry.nation;
  const houses = houseDifferences(base, measure).filter(
    (row) => nation === undefined || ['better', 'worse'].includes(verdictOf(row, nation.typeId)),
  );
  if (houses.length === 0) return null;
  const rowOf = (className: string, row: NationDifference, name: Child): HTMLElement => {
    const title = node('th', '', name);
    title.scope = 'row';
    const cells =
      nation === undefined
        ? base.tribes.map(({ typeId }) => valueCell(row, typeId, false))
        : [plainCell(row.values.get(VIKING)), valueCell(row, nation.typeId)];
    return node('tr', className, title, ...cells);
  };
  const average = averageHouse(base, measure, wholeText);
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
  return fold(text.houses[measure], table);
}
