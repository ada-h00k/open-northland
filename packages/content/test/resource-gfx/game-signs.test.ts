import { describe, expect, it } from 'vitest';
import type { ContentIr } from '../../src/ir/rows.js';
import { buildRecordBinding, resolveGameSignRefs } from '../../src/resource-gfx/index.js';

const SNARE = 106;
const row = (index: number, logicType: number, bob: number) => ({
  index,
  editName: `row ${index}`,
  logicType,
  bmd: 'data/bobs/ls_signs.bmd',
  paletteName: 'signs',
  frames: [{ state: 1, bobIds: [bob] }],
});
const IR = {
  buildings: [{ typeId: 61, game: { signs: [{ landscapeType: SNARE }] } }, { typeId: 7 }],
  landscapeGfx: [row(5, SNARE, 0), row(6, 1, 1), row(7, SNARE, 2)],
} as unknown as ContentIr;

describe('the draw of the hunters’ signs', () => {
  it('is each record of the landscape types a hunters’ house sets, under its own index', () => {
    const refs = resolveGameSignRefs(IR);
    expect(refs.map(({ gfxIndex, node }) => [gfxIndex, node.bob])).toEqual([
      [5, 0],
      [7, 2],
    ]);
    const stems = new Set(refs.map(({ node }) => node.stem));
    expect(Object.keys(buildRecordBinding(refs, stems)?.byGfxIndex ?? {})).toEqual(['5', '7']);
    expect(buildRecordBinding(refs, new Set())).toBeUndefined();
  });
});
