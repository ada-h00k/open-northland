import { GoodType, LandscapeType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  FROST_AMULET_GOOD_TYPE,
  FROST_AMULET_LANDSCAPE_TYPE,
  withEngineFrostAmulet,
} from '../../../src/stages/ir/index.js';

const SPEED_AMULET = 55;
const SPEED_PILE = 79;
/** The pack's goods and pile types run past the frost amulet's ids. */
const PACK_LAST_GOOD = 68;
const PACK_LAST_PILE = 102;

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

describe('withEngineFrostAmulet', () => {
  it('adds the frost amulet at its pinned ids, whatever the pack adds after them', () => {
    const goods = [
      good(SPEED_AMULET, 'amulet_speed', SPEED_PILE),
      good(PACK_LAST_GOOD, 'amulet_wanderer', PACK_LAST_PILE),
    ];
    const frost = withEngineFrostAmulet(tables(goods));
    expect(frost.goods.map((g) => g.typeId)).toEqual([SPEED_AMULET, FROST_AMULET_GOOD_TYPE, PACK_LAST_GOOD]);
    expect(frost.goods.find((g) => g.id === 'amulet_frost')?.landscapeType).toBe(FROST_AMULET_LANDSCAPE_TYPE);
    expect(frost.landscape.find((l) => l.id === 'amulet_frost')?.typeId).toBe(FROST_AMULET_LANDSCAPE_TYPE);
  });

  it('refuses a pack whose own good holds the frost amulet id', () => {
    const goods = [
      good(SPEED_AMULET, 'amulet_speed', SPEED_PILE),
      good(FROST_AMULET_GOOD_TYPE, 'provisions'),
    ];
    expect(() => withEngineFrostAmulet(tables(goods))).toThrow(/provisions takes the frost amulet's id/);
  });
});
