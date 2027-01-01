import { VIKING } from '@open-northland/content/catalog/buildings';
import { formatNumber } from '@open-northland/i18n';
import type { EntryRef, KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { PERCENT } from '../facts/reader.js';
import type { MechanicArticle } from '../nation-mechanics.js';

/** Which way a rule favours a nation; `neither` where the values are only different. */
export type BetterWay = 'higher' | 'lower' | 'neither';

export type DifferenceGroup = 'buildings' | 'economy' | 'experience' | 'soldiers' | 'vehicles' | 'weapons';

export interface DifferenceValue {
  readonly text: string;
  /** What two nations' values compare by. */
  readonly amount: number;
  /** Its change from the standard, where the rule is no share already: +25%. */
  readonly change?: string;
  /** So near the standard that its change rounds to nothing: neither better nor worse. */
  readonly even?: true;
  /** What else the nation does otherwise in the same act, told under the value. */
  readonly extra?: string;
  /** The good type the value counts, shown as its icon after the text. */
  readonly unit?: number;
}

/** A trade, good or house a rule is about; null for one without a page. */
export interface DifferenceSubject {
  readonly text: string;
  readonly entry: EntryRef | null;
}

/** One rule at least one nation plays otherwise. */
export interface NationDifference {
  readonly group: DifferenceGroup;
  readonly label: string;
  /** The article the label leads to; null for a rule its row tells whole. */
  readonly article: MechanicArticle | null;
  /** Whose rule it is, where `subjects` name what he works on. */
  readonly holder: DifferenceSubject | null;
  readonly subjects: readonly DifferenceSubject[];
  readonly better: BetterWay;
  readonly standard: DifferenceValue;
  /** By tribe type; a nation the rule has no value for is absent. */
  readonly values: ReadonlyMap<number, DifferenceValue>;
  /** By tribe type, the sentence that nation's own page adds under the row. */
  readonly notes: ReadonlyMap<number, string>;
  /** What the label leaves unsaid in every table: what stands for the standard. */
  readonly gloss: string | null;
  /** The same rule on other targets, labelled by target alone; a nation's page folds them away. */
  readonly folded: readonly NationDifference[];
}

export interface NationRule {
  readonly group: DifferenceGroup;
  readonly label: string;
  readonly article?: MechanicArticle;
  readonly holder?: DifferenceSubject;
  readonly subjects?: readonly DifferenceSubject[];
  readonly better?: BetterWay;
  readonly read: (tribe: number) => number | undefined;
  readonly write: (amount: number) => string;
  /** The change from the standard is written beside the value: of a `time`, how much faster it makes the act. */
  readonly relative?: 'amount' | 'time';
  /** The rule without any nation's trait; absent, what {@link usualAmount} takes for it. */
  readonly standard?: number;
  readonly extra?: (tribe: number) => string | undefined;
  /** The good type the amounts count. */
  readonly unit?: number;
  readonly note?: (tribe: number, amount: number) => string | undefined;
  readonly gloss?: string;
  /** The nations differ in what the amounts leave out, so the row stands even where those are all alike. */
  readonly stands?: boolean;
}

export type Verdict = 'better' | 'other' | 'same' | 'worse';

/** The value most of `amounts` share, the earliest one of a tie. */
export function mostShared(amounts: readonly number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const amount of amounts) counts.set(amount, (counts.get(amount) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** The Vikings are what the others are measured by, so only their gain over the value most nations share
 *  counts as their own trait. */
function usualAmount(
  amounts: readonly (readonly [tribe: number, amount: number])[],
  better: BetterWay,
): number | undefined {
  const shared = mostShared(amounts.map(([, amount]) => amount));
  const viking = amounts.find(([tribe]) => tribe === VIKING)?.[1];
  if (shared === undefined || viking === undefined || better === 'neither') return viking ?? shared;
  const gains = better === 'higher' ? viking > shared : viking < shared;
  return gains ? shared : viking;
}

const signedPct = (pct: number): string => `${formatNumber(Math.round(pct), 0, 0, true, 'exceptZero')}%`;

/** A share of the usual, written as what it adds or takes; the usual itself is left blank. */
export const modifierText = (pct: number): string => (pct === PERCENT ? '' : signedPct(pct - PERCENT));

/** `own` over `standard` as the share it changes by, +25% or -10%; undefined for one that rounds to nothing. */
function changeText(own: number, standard: number): string | undefined {
  const pct = Math.round((own / standard - 1) * PERCENT);
  return pct === 0 ? undefined : signedPct(pct);
}

/** The rule's row, or none when every nation plays the standard. */
export function differencesOf(base: KnowledgeBase, rule: NationRule): readonly NationDifference[] {
  const amounts = base.tribes.flatMap(({ typeId }) => {
    const amount = rule.read(typeId);
    return amount === undefined ? [] : [[typeId, amount] as const];
  });
  const { better = 'higher' } = rule;
  const standard = rule.standard ?? usualAmount(amounts, better);
  if (standard === undefined) return [];
  if (rule.stands !== true && amounts.every(([, amount]) => amount === standard)) return [];
  const { extra, note, relative, unit } = rule;
  const changeOf = (amount: number): Pick<DifferenceValue, 'change' | 'even'> => {
    if (relative === undefined || amount === standard || standard === 0) return {};
    const change = relative === 'time' ? changeText(standard, amount) : changeText(amount, standard);
    return change === undefined ? { even: true } : { change };
  };
  const value = (amount: number, more?: string): DifferenceValue => ({
    amount,
    text: rule.write(amount),
    ...changeOf(amount),
    ...(more === undefined ? {} : { extra: more }),
    ...(unit === undefined ? {} : { unit }),
  });
  return [
    {
      group: rule.group,
      label: rule.label,
      article: rule.article ?? null,
      holder: rule.holder ?? null,
      subjects: rule.subjects ?? [],
      better,
      standard: value(standard),
      values: new Map(amounts.map(([tribe, amount]) => [tribe, value(amount, extra?.(tribe))])),
      notes: new Map(
        amounts.flatMap(([tribe, amount]) => {
          const told = amount === standard ? undefined : note?.(tribe, amount);
          return told === undefined ? [] : [[tribe, told] as const];
        }),
      ),
      gloss: rule.gloss ?? null,
      folded: [],
    },
  ];
}

const keyOf = (row: NationDifference): string =>
  JSON.stringify([
    row.group,
    row.label,
    row.holder?.text,
    row.better,
    row.gloss,
    row.standard.text,
    row.standard.unit,
    [...row.values].map(([tribe, value]) => [tribe, value.text, value.extra]),
    [...row.notes],
    row.folded.map(keyOf),
  ]);

/** Rows that say the same of several subjects, as one row naming them all. */
export function mergeAlike(rows: readonly NationDifference[]): readonly NationDifference[] {
  const merged = new Map<string, NationDifference>();
  for (const row of rows) {
    const key = keyOf(row);
    const held = merged.get(key);
    merged.set(key, held === undefined ? row : { ...held, subjects: [...held.subjects, ...row.subjects] });
  }
  return [...merged.values()];
}

export function verdictOf(row: NationDifference, tribe: number): Verdict {
  const own = row.values.get(tribe);
  if (own === undefined || own.even === true || own.amount === row.standard.amount) return 'same';
  if (row.better === 'neither') return 'other';
  return own.amount > row.standard.amount === (row.better === 'higher') ? 'better' : 'worse';
}
