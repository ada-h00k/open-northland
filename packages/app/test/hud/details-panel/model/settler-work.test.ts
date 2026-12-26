import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BUILDING_TEMPLE } from '@open-northland/content/catalog/ids/index';
import { JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { messages } from '@open-northland/i18n';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { describe, expect, it } from 'vitest';
import {
  createProductionModelCache,
  createProductSelectionCache,
  productSelectionLabel,
} from '../../../../src/hud/details-panel/model/settler-work.js';
import { buildingEntity, sandboxCtx, snapshotOf } from '../../../support/sandbox.js';

const TEMPLE = 1;
const PRIEST = 2;
const copy = messages().hud.buildingPanel.rites.tasks;

function world(templeRites: boolean, tasks?: { bless: boolean; grace: boolean }) {
  const owner = { Owner: { player: HUMAN_PLAYER } };
  const snapshot = snapshotOf([
    buildingEntity(TEMPLE, BUILDING_TEMPLE, {
      tribe: BYZANTINE,
      components: { ...owner, ...(templeRites ? { TempleRites: {} } : {}) },
    }),
    {
      id: PRIEST,
      components: {
        ...owner,
        Settler: { jobType: JOB_PRIEST, tribe: BYZANTINE },
        JobAssignment: { workplace: TEMPLE },
        ...(tasks === undefined ? {} : { PriestTasks: tasks }),
      },
    },
    {
      id: 3,
      components: {
        SeatGrace: { seats: [{ player: HUMAN_PLAYER, amount: 0, costs: { divineCare: 1, goldenAge: 1 } }] },
      },
    },
  ]);
  const priest = snapshot.entities.find((ent) => ent.id === PRIEST);
  if (priest === undefined) throw new Error('no priest');
  return [snapshot, priest] as const;
}

describe("a priest's tasks as his production", () => {
  const ctx = sandboxCtx();

  it('lists both in a temple with rites, on until the owner turns one off, and none in any other', () => {
    const productionOf = createProductionModelCache(ctx, () => 0);
    const onIn = (...args: Parameters<typeof world>) =>
      productionOf(...world(...args))?.rows.map((row) => row.count > 0);
    expect(onIn(false)).toBeUndefined();
    expect(onIn(true)).toEqual([true, true]);
    expect(onIn(true, { bless: false, grace: true })).toEqual([false, true]);
  });

  it('names the one he does, or all', () => {
    const selectionOf = createProductSelectionCache(ctx, () => 0);
    const wordFor = (...args: Parameters<typeof world>): string | null => {
      const selection = selectionOf(...world(...args));
      return selection === null ? null : productSelectionLabel(selection);
    };
    expect(wordFor(true)).toBe(messages().hud.hoverCard.allProducts);
    expect(wordFor(true, { bless: false, grace: true })).toBe(copy.grace.label);
    expect(wordFor(true, { bless: false, grace: false })).toBeNull();
  });
});
