import { GoodType, LandscapeType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { ENGINE_AMULETS, withEngineAmulets } from '../../../src/stages/ir/engine-amulets.js';

const SPEED_AMULET = 55;
const SPEED_PILE = 79;
const PACK_LAST_GOOD = 68;
const PACK_LAST_PILE = 102;
const FROST_GOOD = 66;

const good = (typeId: number, id: string, landscapeType?: number): GoodType =>
  GoodType.parse({ typeId, id, ...(landscapeType === undefined ? {} : { landscapeType }) });
const pile = (typeId: number, id: string): LandscapeType => LandscapeType.parse({ typeId, id });

const tables = (goods: readonly GoodType[]) => ({
  goods,
  buildings: [],
  vehicles: [],
  landscape: [pile(SPEED_PILE, 'amulet_speed'), pile(PACK_LAST_PILE, 'amulet_wanderer')],
  landscapeGfx: [],
  landscapeGroups: [],
});

describe('withEngineAmulets', () => {
  it('adds each amulet with its pile at its pinned ids, whatever the pack holds around them', () => {
    const goods = [
      good(SPEED_AMULET, 'amulet_speed', SPEED_PILE),
      good(PACK_LAST_GOOD, 'amulet_wanderer', PACK_LAST_PILE),
    ];
    const out = withEngineAmulets(tables(goods));
    const ids = out.goods.map((g) => g.typeId);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(out.goods).toHaveLength(goods.length + ENGINE_AMULETS.length);
    for (const { id, goodType, landscapeType } of ENGINE_AMULETS) {
      expect(out.goods.find((g) => g.typeId === goodType)).toMatchObject({ id, landscapeType });
      expect(out.landscape.find((l) => l.typeId === landscapeType)?.id).toBe(id);
    }
  });

  it("refuses a pack whose own good holds an added amulet's id", () => {
    const goods = [good(SPEED_AMULET, 'amulet_speed', SPEED_PILE), good(FROST_GOOD, 'provisions')];
    expect(() => withEngineAmulets(tables(goods))).toThrow(/provisions takes the id 66 of amulet_frost/);
  });
});
