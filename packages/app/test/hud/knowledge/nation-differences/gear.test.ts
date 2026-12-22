import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { FRANK, knowledgeContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { gearDifferences } from '../../../../src/hud/knowledge/nation-differences/gear.js';

const NATION_SLUG: Readonly<Record<number, string>> = {
  [VIKING]: 'viking',
  [FRANK]: 'frank',
  [BYZANTINE]: 'byzantine',
};
const NATIONS = Object.keys(NATION_SLUG).map(Number);

/** The fixture's spear as each of three nations has it, all swinging the one clip. */
function spears(rows: Readonly<Record<number, Partial<ContentSet['weapons'][number]>>>): ContentSet {
  const content = knowledgeContent();
  const spear = content.weapons.find((weapon) => weapon.id === 'wooden_spear');
  const viking = content.tribes.find((tribe) => tribe.typeId === VIKING);
  if (spear === undefined || viking === undefined) throw new Error('fixture lacks the spear or its nation');
  return {
    ...content,
    tribes: NATIONS.map((typeId) => ({ ...viking, typeId, id: NATION_SLUG[typeId] ?? '' })),
    weapons: NATIONS.map((tribeType) => ({ ...spear, tribeType, ...rows[tribeType] })),
  };
}

const amountsOf = (content: ContentSet) =>
  gearDifferences(createKnowledgeBase(content)).map((row) => ({
    standard: row.standard.amount,
    frank: row.values.get(FRANK)?.amount,
    change: row.values.get(FRANK)?.change,
    folded: row.folded.map((target) => target.values.get(FRANK)?.amount),
  }));

describe('the gear of the nations', () => {
  it('folds the other targets a blow differs on under the bare one', () => {
    const damage = { '0': 100, '1': 50 };
    const rows = amountsOf(
      spears({
        [VIKING]: { damage },
        [FRANK]: { damage: { '0': 150, '1': 75 } },
        [BYZANTINE]: { damage },
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ standard: 100, frank: 150, change: '+50%' });
    expect(rows[0]?.folded).toContain(75);
  });

  it('keeps a row of its own for a target that alone sets a nation apart', () => {
    const rows = amountsOf(
      spears({
        [VIKING]: { damage: { '0': 100, '1': 50 } },
        [FRANK]: { damage: { '0': 150, '1': 50 } },
        [BYZANTINE]: { damage: { '0': 100, '1': 80 } },
      }),
    );
    expect(rows.map((row) => row.standard)).toEqual([100, 50]);
  });

  it('states the speed of a missile', () => {
    const shot = { damage: { '0': 100 }, munitionType: 1 };
    const rows = amountsOf(
      spears({
        [VIKING]: { ...shot, speed: 8 },
        [FRANK]: { ...shot, speed: 4 },
        [BYZANTINE]: { ...shot, speed: 8 },
      }),
    );
    expect(rows).toEqual([{ standard: 8, frank: 4, change: '−50%', folded: [] }]);
  });
});
