import type { BuildingType, ContentSet } from '@open-northland/data';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  HOUSE,
  knowledgeContent,
  VIKING,
} from '../../../../content/test/support/knowledge-content.js';
import { buildingCost, createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { materialBuildings, rawUnits, totalCost } from '../../../src/hud/knowledge/build-cost.js';

const FLOUR = { goodType: GOOD.flour, amount: 1 };
const MILL_TICKS = 10;

/** The mill upgrades to the bakery and both mill flour; the druid upgrades to the smithy. */
function linkedBase(vikingHouses: readonly number[]): KnowledgeBase {
  const content = knowledgeContent();
  const edit = (row: BuildingType): BuildingType => {
    switch (row.typeId) {
      case HOUSE.mill:
        return { ...row, upgradeTarget: HOUSE.bakery };
      case HOUSE.bakery:
        return { ...row, recipes: [...row.recipes, { inputs: [], outputs: [FLOUR], ticks: MILL_TICKS }] };
      case HOUSE.druid:
        return {
          ...row,
          upgradeTarget: HOUSE.smithy,
          construction: [
            { goodType: GOOD.wood, amount: 2 },
            { goodType: GOOD.flour, amount: 1 },
          ],
        };
      case HOUSE.smithy:
        return {
          ...row,
          construction: [
            { goodType: GOOD.wood, amount: 3 },
            { goodType: GOOD.bread, amount: 1 },
            { goodType: GOOD.water, amount: 1 },
          ],
        };
      default:
        return row;
    }
  };
  const tribes = content.tribes.map((tribe) =>
    tribe.typeId === VIKING && tribe.permissions !== undefined
      ? { ...tribe, permissions: { ...tribe.permissions, house: [...vikingHouses] } }
      : tribe,
  );
  const edited: ContentSet = { ...content, buildings: content.buildings.map(edit), tribes };
  return createKnowledgeBase(edited);
}

function house(base: KnowledgeBase, typeId: number) {
  const row = base.buildingByType.get(typeId);
  if (row === undefined) throw new Error(`fixture has house ${typeId}`);
  return row;
}

const ids = (rows: readonly { readonly id: string }[]) => rows.map((row) => row.id);

describe('total cost', () => {
  it('is that of the house the nation builds, beside what the type costs another', () => {
    const OWN_WOOD = 8;
    const content = knowledgeContent();
    const base = createKnowledgeBase({
      ...content,
      buildingLooks: content.buildingLooks.map((look) =>
        look.set === 'viking' ? { ...look, construction: [{ goodType: GOOD.wood, amount: OWN_WOOD }] } : look,
      ),
    });
    const smithy = house(base, HOUSE.smithy);
    const own = [{ goodType: GOOD.wood, amount: OWN_WOOD }];
    expect([buildingCost(smithy, VIKING), totalCost(base, smithy, VIKING)]).toEqual([own, own]);
    expect(buildingCost(smithy, FRANK)).toEqual(smithy.cost);
  });

  it('sums the line up to the level, merged per good', () => {
    const base = linkedBase([]);
    expect(totalCost(base, house(base, HOUSE.smithy), VIKING)).toEqual([
      { goodType: GOOD.water, amount: 1 },
      { goodType: GOOD.wood, amount: 5 },
      { goodType: GOOD.flour, amount: 1 },
      { goodType: GOOD.bread, amount: 1 },
    ]);
    expect(totalCost(base, house(base, HOUSE.druid), VIKING)).toEqual(house(base, HOUSE.druid).cost);
  });
});

describe('raw units', () => {
  it('count a made good as what goes into it, down to the goods nothing makes', () => {
    const base = createKnowledgeBase(knowledgeContent());
    const bill = [
      { goodType: GOOD.wood, amount: 2 },
      { goodType: GOOD.bread, amount: 1 },
    ];
    // A bread is three flour, of which two wheat mill as many as the fixture's mill gives.
    const flour = 2 / (base.buildingByType.get(HOUSE.mill)?.recipes[0]?.outputs[0]?.amount ?? Number.NaN);
    expect(rawUnits(base, bill)).toBeCloseTo(2 + 3 * flour);
  });
});

describe('material buildings', () => {
  it('names the lowest level that makes each made good and nothing for a gathered one', () => {
    const base = linkedBase([]);
    expect(ids(materialBuildings(base, house(base, HOUSE.druid), FRANK))).toEqual(['work_mill_00']);
    expect(ids(materialBuildings(base, house(base, HOUSE.smithy), FRANK))).toEqual([
      'work_bakery_00',
      'work_well_00',
    ]);
  });

  it("keeps to the houses the reader's tribe may raise", () => {
    const base = linkedBase([HOUSE.well]);
    expect(ids(materialBuildings(base, house(base, HOUSE.smithy), VIKING))).toEqual(['work_well_00']);
  });
});
