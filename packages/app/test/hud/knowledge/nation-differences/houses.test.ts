import { BuildingFootprint, type GoodQuantity } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  FRANK_SMITHY_HITPOINTS,
  GOOD,
  HOUSE,
  nationScopedContent,
  SMITHY_HITPOINTS,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import {
  averageHouse,
  defenceHealth,
  houseDifferences,
  towerArchers,
  weightedHouse,
} from '../../../../src/hud/knowledge/nation-differences/houses.js';
import { type NationDifference, verdictOf } from '../../../../src/hud/knowledge/nation-differences/model.js';
import { ARCHERS, nationTowersContent, TOWER_HITPOINTS } from '../../../support/nation-towers-content.js';

const MILL_HITPOINTS = 1000;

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

/** The fixture where the smithy, whose health differs, and a mill alike in both nations shelter people. */
function baseWithDefences() {
  const content = nationScopedContent();
  const defences: readonly number[] = [HOUSE.smithy, HOUSE.mill];
  return createKnowledgeBase({
    ...content,
    buildings: content.buildings.map((house) =>
      defences.includes(house.typeId) ? { ...house, canEnableDefenceMode: true } : house,
    ),
    buildingLooks: content.buildingLooks.flatMap((look) => [
      look,
      { ...look, typeId: HOUSE.mill, hitpoints: MILL_HITPOINTS },
    ]),
  });
}

/** The fixture where each nation's smithy costs the bill told here. */
function baseWithBills(bills: Readonly<Record<'frank' | 'viking', readonly GoodQuantity[]>>) {
  const content = nationScopedContent();
  return createKnowledgeBase({
    ...content,
    buildingLooks: content.buildingLooks.map((look) =>
      look.typeId === HOUSE.smithy
        ? { ...look, construction: [...(look.set === 'frank' ? bills.frank : bills.viking)] }
        : look,
    ),
  });
}

const amounts = (row: NationDifference | null) =>
  row && [VIKING, FRANK].map((tribe) => row.values.get(tribe)?.amount);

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

  it('compare costs in raw goods, and tell apart bills that only weigh the same', () => {
    const wood = (amount: number): GoodQuantity => ({ goodType: GOOD.wood, amount });
    const water = (amount: number): GoodQuantity => ({ goodType: GOOD.water, amount });
    const costs = (viking: readonly GoodQuantity[], frank: readonly GoodQuantity[]) => {
      const [row] = houseDifferences(baseWithBills({ viking, frank }), 'cost');
      return row && { amounts: amounts(row), frank: verdictOf(row, FRANK) };
    };
    expect(costs([wood(5)], [wood(3), water(1)])).toEqual({ amounts: [5, 4], frank: 'better' });
    expect(costs([wood(5)], [wood(3), water(2)])).toEqual({ amounts: [5, 5], frank: 'same' });
    expect(costs([wood(3), water(2)], [water(2), wood(3)])).toBeUndefined();
  });

  it('weigh by how many of each a town has standing', () => {
    const base = baseOnGround({ viking: { smithy: 10, mill: 18 }, frank: { smithy: 4, mill: 28 } });
    expect(amounts(averageHouse(base, 'ground'))).toEqual([14, 16]);
    expect(amounts(weightedHouse(base, 'ground', { work_smithy_00: 3, work_mill_00: 1 }))).toEqual([12, 10]);
    // A town with none of the houses that differ has no average to tell.
    expect(weightedHouse(base, 'ground', { work_well_00: 2 })).toBeNull();
  });

  it('counts the defence houses alike in every nation beside those that differ', () => {
    const base = baseWithDefences();
    const standing = { work_smithy_00: 1, work_mill_00: 3 };
    expect(amounts(weightedHouse(base, 'health', standing))).toEqual([
      SMITHY_HITPOINTS,
      FRANK_SMITHY_HITPOINTS,
    ]);
    const mills = 3 * MILL_HITPOINTS;
    expect(amounts(defenceHealth(base, standing))).toEqual([
      (SMITHY_HITPOINTS + mills) / 4,
      (FRANK_SMITHY_HITPOINTS + mills) / 4,
    ]);
    expect(defenceHealth(baseWithout(), standing)).toBeNull(); // no house of it shelters anyone
  });

  it("judges a nation's defence by its own towers, each as common in its towns as the mix says", () => {
    const base = createKnowledgeBase(nationTowersContent());
    // A mean over both nations' towns: the Vikings alone have the first two, the Franks alone the last.
    const standing = { tower_00: 1, tower_01: 1, tower: 3 };
    expect(amounts(defenceHealth(base, standing))).toEqual([
      (TOWER_HITPOINTS.vikingLower + TOWER_HITPOINTS.vikingUpper) / 2,
      TOWER_HITPOINTS.frankSingle,
    ]);
  });

  it("compares the archers of the nations' towers level by level, a tower without levels on the first", () => {
    const base = createKnowledgeBase(nationTowersContent());
    const levels = towerArchers(base);
    // The second level, which the Vikings alone have here, sets nobody apart from them.
    expect(levels.map((row) => amounts(row))).toEqual([[ARCHERS.vikingLower, ARCHERS.frankSingle]]);
    expect(levels[0]?.values.get(FRANK)?.extra).toBe(messages().knowledge.entry.nation.values.oneTower);
    expect(levels[0]?.values.get(VIKING)?.extra).toBeUndefined();
  });
});
