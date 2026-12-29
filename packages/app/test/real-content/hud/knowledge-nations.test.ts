import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { HOUSE_MIX } from '../../../src/hud/knowledge/nation-differences/house-mix.js';
import {
  defenceHealth,
  houseArchers,
  houseDifferences,
  raisedTowers,
  weightedHouse,
} from '../../../src/hud/knowledge/nation-differences/houses.js';
import { nationDifferences, verdictOf } from '../../../src/hud/knowledge/nation-differences/index.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

const BARE_ID = /^\d+$/;

describe.runIf(hasRealIr())('the nations of the served content', () => {
  it('each differ from the standard, in rows that name everything they are about', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const rows = nationDifferences(base);
    for (const { typeId, name } of base.tribes) {
      expect(
        rows.some((row) => verdictOf(row, typeId) !== 'same'),
        name,
      ).toBe(true);
    }
    const names = rows.flatMap((row) => [row.holder, ...row.subjects].flatMap((it) => it?.text ?? []));
    expect(names.filter((name) => BARE_ID.test(name))).toEqual([]);
  });

  it('weigh their houses by a count that knows every building', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const shown = houseDifferences(base, 'ground').flatMap((row) => row.holder?.entry?.id ?? []);
    const uncounted = shown.filter((id) => HOUSE_MIX.standing[id] === undefined);
    expect(uncounted, 'count the towns again with `npm run bench:house-mix`').toEqual([]);
    expect(weightedHouse(base, 'ground')).not.toBeNull();
    expect(weightedHouse(base, 'health')).not.toBeNull();
    expect(weightedHouse(base, 'cost')).not.toBeNull();
    expect(defenceHealth(base)).not.toBeNull();
  });

  it('man and shelter in their towers as many as the owner ruled', async () => {
    const { merge } = await loadContentUnderTest();
    const base = createKnowledgeBase(merge.content);
    const towers = base.tribes.map(({ typeId }) => [
      merge.content.tribes.find((tribe) => tribe.typeId === typeId)?.id,
      raisedTowers(base, typeId).map((tower) => [houseArchers(tower, typeId), tower.shelterCapacity]),
    ]);
    expect(Object.fromEntries(towers)).toEqual({
      viking: [
        [3, 10],
        [6, 15],
      ],
      frank: [
        [4, 10],
        [8, 15],
      ],
      byzantine: [
        [4, 10],
        [8, 15],
        [10, 20],
      ],
      saracen: [[5, 15]],
      egypt: [
        [4, 10],
        [8, 15],
      ],
    });
  });
});
