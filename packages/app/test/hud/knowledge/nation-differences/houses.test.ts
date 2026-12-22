import { describe, expect, it } from 'vitest';
import {
  FRANK,
  FRANK_SMITHY_HITPOINTS,
  HOUSE,
  nationScopedContent,
  SMITHY_HITPOINTS,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { averageHouse, houseDifferences } from '../../../../src/hud/knowledge/nation-differences/houses.js';
import { verdictOf } from '../../../../src/hud/knowledge/nation-differences/model.js';

/** The fixture with the Vikings barred from the `refused` houses. */
function baseWithout(refused: readonly number[] = []) {
  const content = nationScopedContent();
  return createKnowledgeBase({
    ...content,
    tribes: content.tribes.map((tribe) =>
      tribe.permissions === undefined
        ? tribe
        : {
            ...tribe,
            permissions: {
              ...tribe.permissions,
              house: tribe.permissions.house.filter((type) => !refused.includes(type)),
            },
          },
    ),
  });
}

describe('the houses that differ by nation', () => {
  it('measure every nation against the Vikings, who are never marked', () => {
    const [row, ...more] = houseDifferences(baseWithout(), 'health');
    expect(more).toEqual([]);
    if (row === undefined) throw new Error('fixture lacks a house that differs');
    expect(row.standard.amount).toBe(SMITHY_HITPOINTS);
    expect(row.values.get(FRANK)?.amount).toBe(FRANK_SMITHY_HITPOINTS);
    expect([VIKING, FRANK].map((tribe) => verdictOf(row, tribe))).toEqual(['same', 'better']);
  });

  it('leave out a house one of the two may not build', () => {
    expect(houseDifferences(baseWithout([HOUSE.smithy]), 'health')).toEqual([]);
  });

  it('average over the houses every nation builds', () => {
    expect(averageHouse(baseWithout(), 'ground')).toBeNull();
    const health = averageHouse(baseWithout(), 'health');
    expect(health?.standard.amount).toBe(SMITHY_HITPOINTS);
    expect(health?.values.get(FRANK)?.amount).toBe(FRANK_SMITHY_HITPOINTS);
    expect(averageHouse(baseWithout([HOUSE.smithy]), 'health')).toBeNull();
  });
});
