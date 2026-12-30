import type { GoodQuantity } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { amountText } from '../entry-format.js';
import { nationHasGood } from '../nations.js';
import { differencesOf, type NationDifference } from './model.js';
import { goodSubject } from './subjects.js';

const holds = (bill: readonly GoodQuantity[], row: GoodQuantity): boolean =>
  bill.some((other) => other.goodType === row.goodType && other.amount === row.amount);

/** A good that forms in the bag from any of several pairs, told by the first part each nation has of those
 *  that tell the pairs apart. */
function formedDifferences(base: KnowledgeBase): readonly NationDifference[] {
  return base.goods.flatMap(({ typeId, equip }) => {
    const pairs = equip?.formedFrom ?? [];
    const parts = [...new Set(pairs.flat())]
      .filter((id) => !pairs.every((pair) => pair.includes(id)))
      .flatMap((id) => base.goodById.get(id) ?? []);
    return differencesOf(base, {
      group: 'economy',
      label: messages().knowledge.entry.nation.rows.ingredient,
      subjects: [goodSubject(base, typeId)],
      better: 'neither',
      read: (tribe) => parts.find((part) => nationHasGood(base, part.typeId, tribe))?.typeId,
      write: (part) => `${goodSubject(base, part).text} ${amountText(1)}`,
    });
  });
}

/** The goods some nations make from other ingredients, each told by those not every nation's recipe takes.
 *  A good that several houses make is told once, by the first of them. */
export function recipeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const told = new Set<number>();
  const made = base.buildings.flatMap((house) => {
    const goods = new Set(house.nationRecipes.map(({ recipe }) => recipe.madeGood));
    return [...goods].flatMap((madeGood) => {
      const common = house.recipes.find((row) => row.madeGood === madeGood);
      if (madeGood === null || common === undefined || told.has(madeGood)) return [];
      told.add(madeGood);
      const own = house.nationRecipes.filter(({ recipe }) => recipe.madeGood === madeGood);
      const bills = [common, ...own.map(({ recipe }) => recipe)].map((recipe) => recipe.namedInputs);
      return differencesOf(base, {
        group: 'economy',
        label: messages().knowledge.entry.nation.rows.ingredient,
        subjects: [goodSubject(base, madeGood)],
        better: 'neither',
        standard: 0,
        read: (tribe) => own.findIndex(({ nations }) => nations.includes(tribe)) + 1,
        write: (index) =>
          (bills[index] ?? [])
            .filter((row) => !bills.every((bill) => holds(bill, row)))
            .map((row) => `${goodSubject(base, row.goodType).text} ${amountText(row.amount)}`)
            .join(', '),
      });
    });
  });
  return [...made, ...formedDifferences(base)];
}
