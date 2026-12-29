import { describe, expect, it } from 'vitest';
import type { ContentIr } from '../../src/ir/rows.js';
import { buildPalisadeBinding, resolvePalisadeGfxRefs } from '../../src/object-gfx/palisades.js';

const STONE = 88;
const BUILD_STRIKE = 9;
const FULL = 150;
const WALL = 1028;
const OPEN_GATE = 1035;

const row = (index: number, editName: string, full: number, lowest: number) => ({
  index,
  editName,
  logicType: STONE,
  bmd: 'data/bobs/wall.bmd',
  paletteName: 'dungeon01',
  frames: [
    { state: FULL, bobIds: [full] },
    { state: 1, bobIds: [lowest] },
  ],
});

const ir = {
  landscape: [
    {
      typeId: STONE,
      id: 'stone_wall',
      maxValency: FULL,
      playerIdAllowed: true,
      transitions: [[BUILD_STRIKE, 0, 0, 1]],
    },
  ],
  landscapeGfx: [row(WALL, 'stone_wall_h', 4, 5), row(OPEN_GATE, 'stone_gate_h_open', 6, 6)],
} as unknown as ContentIr;

describe('stone wall pieces', () => {
  it('take the lowest state for the building site and stand whole at every strength', () => {
    const refs = resolvePalisadeGfxRefs(ir);
    const layer = refs.records[0]?.stem ?? '';
    const binding = buildPalisadeBinding(refs, new Set([layer]));
    expect(binding?.byGfxIndex[WALL]).toEqual([{ layer, bob: 4 }]);
    expect(binding?.sites).toEqual({ [WALL]: { layer, bob: 5 } });
  });
});
