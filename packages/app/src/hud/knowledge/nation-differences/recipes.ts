import type { GoodQuantity } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { EntryRef, KnowledgeBase, KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { recipeTicks } from '../chains.js';
import { amountText, ticksText } from '../entry-format.js';
import { entryNations } from '../nations.js';
import { differencesOf, type NationDifference } from './model.js';
import { goodSubject } from './subjects.js';

const holds = (bill: readonly GoodQuantity[], row: GoodQuantity): boolean =>
  bill.some((other) => other.goodType === row.goodType && other.amount === row.amount);

/** The goods some nations make from other ingredients, each told by those not every nation's recipe takes.
 *  A good that several houses make is told once, by the first of them. */
export function recipeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const told = new Set<number>();
  return base.buildings.flatMap((house) => {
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
}

/** The goods some nation's craftsman takes longer or shorter over, each timed in the first house that several
 *  nations make it in: a house of one nation alone works its own way, and has no other to be told against. */
export function craftTimeDifferences(base: KnowledgeBase): readonly NationDifference[] {
  const told = new Set<number>();
  const admitted = (ref: EntryRef): readonly KnowledgeTribe[] => entryNations(base, ref) ?? base.tribes;
  return base.buildings.flatMap((house) => {
    const builders = new Set(admitted({ kind: 'building', id: house.id }));
    return house.recipes.flatMap((recipe) => {
      const good = recipe.madeGood === null ? undefined : base.goodByType.get(recipe.madeGood);
      if (good === undefined || told.has(good.typeId)) return [];
      const makers = admitted({ kind: 'good', id: good.id }).filter((tribe) => builders.has(tribe));
      if (makers.length < 2) return [];
      told.add(good.typeId);
      return differencesOf(base, {
        group: 'economy',
        label: messages().knowledge.entry.nation.rows.craftTime,
        subjects: [goodSubject(base, good.typeId)],
        better: 'lower',
        relative: 'amount',
        read: (tribe) =>
          makers.some((maker) => maker.typeId === tribe)
            ? recipeTicks(base, house, recipe, tribe)
            : undefined,
        write: ticksText,
      });
    });
  });
}
