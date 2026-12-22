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
import {
  type HouseDifference,
  houseDifferences,
  houseVerdict,
} from '../../../../src/hud/knowledge/nation-differences/houses.js';

const THIRD = 3;

describe('the houses that differ by nation', () => {
  it('name each nation its own hit points, and leave out a house one of the two may not build', () => {
    const content = nationScopedContent();
    const amounts = (refused: readonly number[]) =>
      houseDifferences(
        createKnowledgeBase({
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
        }),
        'health',
      ).map((row) => [row.house.typeId, ...row.amounts]);
    expect(amounts([])).toEqual([
      [HOUSE.smithy, [VIKING, SMITHY_HITPOINTS], [FRANK, FRANK_SMITHY_HITPOINTS]],
    ]);
    expect(amounts([HOUSE.smithy])).toEqual([]);
  });

  it('mark the best and the worst, but no value most nations share', () => {
    const row = { amounts: new Map([VIKING, FRANK, THIRD].map((tribe, index) => [tribe, index])) };
    const shared = {
      amounts: new Map([VIKING, FRANK, THIRD].map((tribe) => [tribe, tribe === FRANK ? 1 : 2])),
    };
    const verdicts = (difference: Pick<HouseDifference, 'amounts'>, measure: 'ground' | 'health') =>
      [VIKING, FRANK, THIRD].map((tribe) => houseVerdict(difference as HouseDifference, measure, tribe));
    expect(verdicts(row, 'health')).toEqual(['worse', 'same', 'better']);
    expect(verdicts(row, 'ground')).toEqual(['better', 'same', 'worse']);
    expect(verdicts(shared, 'health')).toEqual(['same', 'worse', 'same']);
  });
});
