import type { GoodQuantity } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { amountText } from '../entry-format.js';
import { differencesOf, type NationDifference } from './model.js';
import { goodSubject } from './subjects.js';

const holds = (bill: readonly GoodQuantity[], row: GoodQuantity): boolean =>
  bill.some((other) => other.goodType === row.goodType && other.amount === row.amount);

/** The goods some nations make from other ingredients, told by the ingredients that differ. */
export function recipeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  return base.buildings.flatMap((house) =>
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
}
