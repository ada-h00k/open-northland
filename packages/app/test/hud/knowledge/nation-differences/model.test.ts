import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  type BetterWay,
  differencesOf,
  mergeAlike,
  modifierText,
  type NationDifference,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/model.js';

const NATIONS = [1, 2, 3];
const base = { tribes: NATIONS.map((typeId) => ({ typeId })) } as unknown as KnowledgeBase;

const rowsOf = (
  amounts: readonly (number | undefined)[],
  rule: {
    readonly standard?: number;
    readonly better?: BetterWay;
    readonly subject?: string;
    readonly relative?: 'amount' | 'time';
  } = {},
): readonly NationDifference[] =>
  differencesOf(base, {
    group: 'economy',
    label: 'rule',
    subjects: [{ text: rule.subject ?? 'thing', entry: null }],
    ...(rule.better === undefined ? {} : { better: rule.better }),
    ...(rule.standard === undefined ? {} : { standard: rule.standard }),
    ...(rule.relative === undefined ? {} : { relative: rule.relative }),
    read: (tribe) => amounts[NATIONS.indexOf(tribe)],
    write: String,
  });

const verdicts = (rows: readonly NationDifference[]) =>
  rows.map((row) => NATIONS.map((tribe) => verdictOf(row, tribe)));

describe('nation differences', () => {
  it('state no rule every nation shares', () => {
    expect(rowsOf([5, 5, 5])).toEqual([]);
    expect(rowsOf([5, 5, 5], { standard: 5 })).toEqual([]);
  });

  it('measure against the Vikings, whose own gain alone counts as their trait', () => {
    expect(rowsOf([3, 5, 5])[0]?.standard.amount).toBe(3);
    expect(rowsOf([7, 5, 5])[0]?.standard.amount).toBe(5);
    expect(rowsOf([7, 5, 5], { better: 'lower' })[0]?.standard.amount).toBe(7);
    expect(rowsOf([7, 7, 5], { standard: 5 })[0]?.standard.amount).toBe(5);
  });

  it('write a share as what it adds or takes, and the usual share as nothing', () => {
    expect([150, 100, 50].map(modifierText)).toEqual(['+50%', '', '\u221250%']);
  });

  it('write a change of a time as the change of its pace', () => {
    const changes = (relative: 'amount' | 'time') =>
      [...(rowsOf([10, 8, 10], { better: 'lower', relative })[0]?.values.values() ?? [])].map(
        (value) => value.change,
      );
    expect(changes('amount')).toEqual([undefined, '−20%', undefined]);
    expect(changes('time')).toEqual([undefined, '+25%', undefined]);
  });

  it('call a change that rounds to nothing even, neither better nor worse', () => {
    const NEAR = 1001;
    const rows = rowsOf([1000, NEAR, 1100], { better: 'higher', relative: 'amount' });
    expect([...(rows[0]?.values.values() ?? [])].map((value) => value.change)).toEqual([
      undefined,
      undefined,
      '+10%',
    ]);
    expect(verdicts(rows)).toEqual([['same', 'same', 'better']]);
  });

  it('judge a value by which way is better', () => {
    expect(verdicts(rowsOf([7, 5, 3], { standard: 5 }))).toEqual([['better', 'same', 'worse']]);
    expect(verdicts(rowsOf([7, 5, 3], { standard: 5, better: 'lower' }))).toEqual([
      ['worse', 'same', 'better'],
    ]);
    expect(verdicts(rowsOf([7, 5, 3], { standard: 5, better: 'neither' }))).toEqual([
      ['other', 'same', 'other'],
    ]);
  });

  it('call a nation without the thing neither better nor worse', () => {
    expect(verdicts(rowsOf([undefined, 5, 7], { standard: 5 }))).toEqual([['same', 'same', 'better']]);
  });

  it('put things with the same numbers into one row', () => {
    const rows = [
      ...rowsOf([7, 5, 5], { subject: 'sword' }),
      ...rowsOf([7, 5, 5], { subject: 'spear' }),
      ...rowsOf([8, 5, 5], { subject: 'bow' }),
    ];
    expect(mergeAlike(rows).map((row) => row.subjects.map((subject) => subject.text))).toEqual([
      ['sword', 'spear'],
      ['bow'],
    ]);
  });

  it('keep rows apart that stand on another measure or fold other numbers', () => {
    const [plain] = rowsOf([7, 5, 5], { subject: 'sword' });
    if (plain === undefined) throw new Error('the rule has no row');
    const rows = [
      plain,
      { ...plain, gloss: 'against another thing' },
      { ...plain, better: 'lower' as const },
      { ...plain, folded: rowsOf([9, 5, 5]) },
      { ...plain, folded: rowsOf([8, 5, 5]) },
    ];
    expect(mergeAlike(rows)).toHaveLength(rows.length);
  });
});
