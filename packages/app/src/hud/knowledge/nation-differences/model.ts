import { formatNumber } from '@open-northland/i18n';
import type { EntryRef, KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { PERCENT } from '../facts/reader.js';

/** Which way a rule favours a nation; `neither` where the values are only different. */
export type BetterWay = 'higher' | 'lower' | 'neither';

export type DifferenceGroup = 'economy' | 'heroes' | 'soldiers' | 'vehicles' | 'weapons';

export interface DifferenceValue {
  readonly text: string;
  /** What two nations' values compare by. */
  readonly amount: number;
  /** Its change from the standard, where the rule is no share already: +25%. */
  readonly change?: string;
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
  /** Whose rule it is, where `subjects` name what he works on. */
  readonly holder: DifferenceSubject | null;
  readonly subjects: readonly DifferenceSubject[];
  readonly better: BetterWay;
  readonly standard: DifferenceValue;
  /** By tribe type; a nation the rule has no value for is absent. */
  readonly values: ReadonlyMap<number, DifferenceValue>;
  /** By tribe type, the sentence that nation's own page adds under the row. */
  readonly notes: ReadonlyMap<number, string>;
  /** What the standard is, where it is another thing than the subject. */
  readonly basis: string | null;
  /** The same rule on other targets, labelled by target alone; a nation's page folds them away. */
  readonly folded: readonly NationDifference[];
}

export interface NationRule {
  readonly group: DifferenceGroup;
  readonly label: string;
  readonly holder?: DifferenceSubject;
  readonly subjects?: readonly DifferenceSubject[];
  readonly better?: BetterWay;
  readonly read: (tribe: number) => number | undefined;
  readonly write: (amount: number) => string;
  /** The change from the standard is written beside the value. */
  readonly relative?: boolean;
  /** The rule without any nation's trait; absent, the value most nations share. */
  readonly standard?: number;
  readonly note?: (tribe: number, amount: number) => string;
  readonly basis?: string;
}

export type Verdict = 'better' | 'other' | 'same' | 'worse';

/** The value most of `amounts` share, the earliest one of a tie. */
function mostShared(amounts: readonly number[]): number | undefined {
  const counts = new Map<number, number>();
  for (const amount of amounts) counts.set(amount, (counts.get(amount) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** `own` over `standard` as the share it changes by: +25%, -10%. */
const changeText = (own: number, standard: number): string =>
  `${formatNumber(Math.round((own / standard - 1) * PERCENT), 0, 0, true, 'exceptZero')}%`;

/** The rule's row, or none when every nation plays the standard. */
export function differencesOf(base: KnowledgeBase, rule: NationRule): readonly NationDifference[] {
  const amounts = base.tribes.flatMap(({ typeId }) => {
    const amount = rule.read(typeId);
    return amount === undefined ? [] : [[typeId, amount] as const];
  });
  const standard = rule.standard ?? mostShared(amounts.map(([, amount]) => amount));
  if (standard === undefined || amounts.every(([, amount]) => amount === standard)) return [];
  const { note, relative = false } = rule;
  const value = (amount: number): DifferenceValue => ({
    amount,
    text: rule.write(amount),
    ...(relative && standard !== 0 && amount !== standard ? { change: changeText(amount, standard) } : {}),
  });
  return [
    {
      group: rule.group,
      label: rule.label,
      holder: rule.holder ?? null,
      subjects: rule.subjects ?? [],
      better: rule.better ?? 'higher',
      standard: value(standard),
      values: new Map(amounts.map(([tribe, amount]) => [tribe, value(amount)])),
      notes: new Map(
        note === undefined
          ? []
          : amounts.flatMap(([tribe, amount]) => (amount === standard ? [] : [[tribe, note(tribe, amount)]])),
      ),
      basis: rule.basis ?? null,
      folded: [],
    },
  ];
}

const keyOf = (row: NationDifference): string =>
  JSON.stringify([
    row.group,
    row.label,
    row.holder?.text,
    row.standard.text,
    [...row.values].map(([tribe, value]) => [tribe, value.text]),
    [...row.notes],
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
  if (own === undefined || own.amount === row.standard.amount) return 'same';
  if (row.better === 'neither') return 'other';
  return own.amount > row.standard.amount === (row.better === 'higher') ? 'better' : 'worse';
}
