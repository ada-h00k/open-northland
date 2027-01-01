import { EGYPTIAN } from '@open-northland/content/catalog/civilizations';
import { JOB_SMITH } from '@open-northland/content/catalog/jobs';
import { BuildingType, type ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  FRANK,
  GOOD,
  HOUSE,
  nationScopedContent,
  VIKING,
} from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { verdictOf } from '../../../../src/hud/knowledge/nation-differences/model.js';
import {
  craftTimeDifferences,
  recipeDifferences,
} from '../../../../src/hud/knowledge/nation-differences/recipes.js';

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

describe('the crafting times of the nations', () => {
  const PRODUCE_ATOMIC = 63;
  const SMITHY = 169;
  const COMMON_TICKS = 240;
  const SLOW_TICKS = 360;

  /** A smithy making `GOOD.amulet_food` by the clip each nation of `ticks` binds; the Vikings build it only
   *  when `shared`. */
  const smithyOf = (ticks: ReadonlyMap<number, number>, shared: boolean): ContentSet => {
    const content = nationScopedContent();
    const clipName = (tribe: number) => `smith_${tribe}`;
    return {
      ...content,
      goods: content.goods.map((good) =>
        good.typeId === GOOD.amulet_food
          ? { ...good, atomics: { ...good.atomics, produce: PRODUCE_ATOMIC } }
          : good,
      ),
      tribes: content.tribes.map((tribe) => ({
        ...tribe,
        ...(tribe.permissions === undefined
          ? {}
          : { permissions: { ...tribe.permissions, house: shared ? [SMITHY] : [] } }),
        atomicBindings: [
          ...tribe.atomicBindings,
          { jobType: JOB_SMITH, atomicId: PRODUCE_ATOMIC, animation: clipName(tribe.typeId) },
        ],
      })),
      atomicAnimations: [
        ...content.atomicAnimations,
        ...[...ticks].map(([tribe, length]) => ({
          id: clipName(tribe),
          name: clipName(tribe),
          length,
          interruptible: false,
          events: [],
        })),
      ],
      buildings: [
        BuildingType.parse({
          typeId: SMITHY,
          id: 'work_smithy_00',
          kind: 'workplace',
          workers: [{ jobType: JOB_SMITH, count: 1 }],
          produces: [GOOD.amulet_food],
          recipes: [
            {
              inputs: [{ goodType: GOOD.wood, amount: 1 }],
              outputs: [{ goodType: GOOD.amulet_food, amount: 1 }],
              ticks: WORK_TICKS,
            },
          ],
        }),
      ],
    };
  };
  const rowsOf = (frankTicks: number, shared = true) =>
    craftTimeDifferences(
      createKnowledgeBase(
        smithyOf(
          new Map([
            [VIKING, COMMON_TICKS],
            [FRANK, frankTicks],
          ]),
          shared,
        ),
      ),
    );

  it('state a good whose craftsman takes longer in one nation, and none made alike or in a house of one', () => {
    const [row, ...others] = rowsOf(SLOW_TICKS);
    expect(others).toEqual([]);
    expect(row?.subjects.map(({ entry }) => entry?.id)).toEqual(['amulet_food']);
    expect(row?.values.get(FRANK)).toMatchObject({ amount: SLOW_TICKS, change: '+50%' });
    expect(row === undefined ? undefined : verdictOf(row, FRANK)).toBe('worse');
    expect(rowsOf(COMMON_TICKS)).toEqual([]);
    expect(rowsOf(SLOW_TICKS, false)).toEqual([]);
  });
});
