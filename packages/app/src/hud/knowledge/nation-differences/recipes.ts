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

/** The goods some nations make from other ingredients, told by the ingredients that differ. */
export function recipeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const made = base.buildings.flatMap((house) =>
    house.nationRecipes.flatMap(({ nations, recipe }) => {
      const { madeGood } = recipe;
      const common = house.recipes.find((row) => row.madeGood === madeGood);
      if (madeGood === null || common === undefined) return [];
      const bill = (own: readonly GoodQuantity[], other: readonly GoodQuantity[]): string =>
        own
          .filter((row) => !holds(other, row))
          .map((row) => `${goodSubject(base, row.goodType).text} ${amountText(row.amount)}`)
          .join(', ');
      const theirs = bill(recipe.namedInputs, common.namedInputs);
      const usual = bill(common.namedInputs, recipe.namedInputs);
      return differencesOf(base, {
        group: 'economy',
        label: messages().knowledge.entry.nation.rows.ingredient,
        subjects: [goodSubject(base, madeGood)],
        better: 'neither',
        standard: 0,
        read: (tribe) => (nations.includes(tribe) ? 1 : 0),
        write: (own) => (own > 0 ? theirs : usual),
      });
    }),
  );
  return [...made, ...formedDifferences(base)];
}
