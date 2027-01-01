import { EGYPTIAN } from '@open-northland/content/catalog/civilizations';
import { BuildingType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  HOUSE,
  nationScopedContent,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { recipeDifferences } from '../../../../src/hud/knowledge/nation-differences/recipes.js';

const LARGER_DRUID = 168;
const WORK_TICKS = 100;

describe('the recipes of the nations', () => {
  it('state one row per good, however many houses make it, each nation by what its own recipe takes', () => {
    const content = nationScopedContent();
    const viking = content.tribes.find((tribe) => tribe.typeId === VIKING);
    if (viking === undefined) throw new Error('fixture lacks the nation');
    const amuletOf = (goodType: number, amount: number) => ({
      inputs: [
        { goodType: GOOD.wood, amount: 1 },
        { goodType, amount },
      ],
      outputs: [{ goodType: GOOD.amulet_food, amount: 1 }],
      ticks: WORK_TICKS,
    });
    const druid = BuildingType.parse({
      typeId: HOUSE.druid,
      id: 'work_druid_00',
      kind: 'workplace',
      produces: [GOOD.amulet_food],
      recipes: [amuletOf(GOOD.water, 1)],
      nationRecipes: [
        { nations: [FRANK], recipe: amuletOf(GOOD.flour, 1) },
        { nations: [EGYPTIAN], recipe: amuletOf(GOOD.flour, 3) },
      ],
    });
    const larger = { ...druid, typeId: LARGER_DRUID, id: 'work_druid_01' };
    const base = createKnowledgeBase({
      ...content,
      tribes: [...content.tribes, { ...viking, typeId: EGYPTIAN, id: 'egypt' }],
      buildings: [...content.buildings.filter((house) => house.typeId !== HOUSE.druid), druid, larger],
    });
    const [row, ...others] = recipeDifferences(base);
    expect(others).toEqual([]);
    const nameOf = (id: string): string | undefined => base.goodById.get(id)?.name;
    expect([VIKING, FRANK, EGYPTIAN].map((tribe) => row?.values.get(tribe)?.text)).toEqual([
      `${nameOf('water')} x1`,
      `${nameOf('flour')} x1`,
      `${nameOf('flour')} x3`,
    ]);
  });
});
