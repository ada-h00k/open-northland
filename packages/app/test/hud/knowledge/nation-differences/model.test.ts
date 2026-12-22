import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  type BetterWay,
  differencesOf,
  mergeAlike,
  type NationDifference,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/model.js';

const NATIONS = [1, 2, 3];
const base = { tribes: NATIONS.map((typeId) => ({ typeId })) } as unknown as KnowledgeBase;

const rowsOf = (
  amounts: readonly (number | undefined)[],
  rule: { readonly standard?: number; readonly better?: BetterWay; readonly subject?: string } = {},
): readonly NationDifference[] =>
  differencesOf(base, {
    group: 'economy',
    label: 'rule',
    subjects: [{ text: rule.subject ?? 'thing', entry: null }],
    ...(rule.better === undefined ? {} : { better: rule.better }),
    ...(rule.standard === undefined ? {} : { standard: rule.standard }),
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

  it('measure against the value most nations have, or against the rule without traits', () => {
    expect(rowsOf([7, 5, 5])[0]?.standard.amount).toBe(5);
    expect(rowsOf([7, 7, 5], { standard: 5 })[0]?.standard.amount).toBe(5);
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
});
