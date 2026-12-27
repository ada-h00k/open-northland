import { BuildingFootprint } from '@open-northland/data';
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
  averageHouse,
  houseDifferences,
  weightedGround,
} from '../../../../src/hud/knowledge/nation-differences/houses.js';
import { type NationDifference, verdictOf } from '../../../../src/hud/knowledge/nation-differences/model.js';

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

/** The fixture where each nation's smithy and mill stand on as many map points as told here. */
function baseOnGround(ground: Readonly<Record<'frank' | 'viking', { smithy: number; mill: number }>>) {
  const content = nationScopedContent();
  const looks = content.buildingLooks.flatMap((look) => {
    const { mill, smithy } = look.set === 'frank' ? ground.frank : ground.viking;
    const on = (points: number) =>
      BuildingFootprint.parse({ blocked: Array.from({ length: points }, (_, dx) => ({ dx, dy: 0 })) });
    return [
      { ...look, footprint: on(smithy) },
      { ...look, typeId: HOUSE.mill, footprint: on(mill) },
    ];
  });
  return createKnowledgeBase({ ...content, buildingLooks: looks });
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

  it('weigh by how many of each a town has standing', () => {
    const base = baseOnGround({ viking: { smithy: 10, mill: 18 }, frank: { smithy: 4, mill: 28 } });
    const read = (row: NationDifference | null) =>
      row && [VIKING, FRANK].map((tribe) => row.values.get(tribe)?.amount);
    expect(read(averageHouse(base, 'ground'))).toEqual([14, 16]);
    expect(read(weightedGround(base, { work_smithy_00: 3, work_mill_00: 1 }))).toEqual([12, 10]);
    // A town with none of the houses that differ has no average to tell.
    expect(weightedGround(base, { work_well_00: 2 })).toBeNull();
  });
});
