import type { ContentSet } from '@open-northland/data';
import { buildLook } from '../../core/content-index/looks.js';
import { type ContentIndex, contentIndex } from '../../core/content-index.js';
import { isCarrierJob } from './workplace.js';

const tradesByNation = new WeakMap<ContentIndex, Map<number, ReadonlySet<number>>>();

/** The trades that make goods in a house `nation` builds: the operators of its workshops, its farm and its
 *  herbalist's hut. Whoever only gathers, carries or builds is none of them. One shared set per nation. */
export function workshopTradesOf(content: ContentSet, nation: number): ReadonlySet<number> {
  const index = contentIndex(content);
  let byNation = tradesByNation.get(index);
  if (byNation === undefined) {
    byNation = new Map();
    tradesByNation.set(index, byNation);
  }
  let trades = byNation.get(nation);
  if (trades === undefined) {
    const made = content.buildings.filter(
      (type) =>
        (type.produces.length > 0 || type.recipes.length > 0) &&
        buildLook(index.looks, nation, type.typeId) !== undefined,
    );
    trades = new Set(
      made
        .flatMap((type) => [...(index.operatorJobsByBuilding.get(type.typeId) ?? [])])
        .filter((job) => !isCarrierJob({ content }, job)),
    );
    byNation.set(nation, trades);
  }
  return trades;
}
