import { JOB_TRADER } from '@open-northland/content/catalog/jobs';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { expect, it } from 'vitest';
import { workplaceRow } from '../../../../src/hud/details-panel/model/settler-household.js';
import { buildingEntity, sandboxCtx, snapshotOf } from '../../../support/sandbox.js';

const TRADER = 1;
const MARKET_HOUSE = 2;

it('offers a trader a workplace only once his seat has a market', () => {
  const base = sandboxCtx();
  const [house] = base.buildings;
  if (house === undefined) throw new Error('no building in the sandbox content');
  const market = {
    ...house,
    workers: [{ jobType: JOB_TRADER, count: 3 }],
    market: {
      purse: 100,
      pursePerPerson: 0,
      buyPct: 125,
      sellFloorPct: 40,
      buyCeilingPct: 250,
      recoverySeconds: 600,
      talkValue: 10,
      dealSeconds: 2,
      goods: [{ goodType: 1, value: 20, depth: 60, sellable: true }],
    },
  };
  const ctx = { ...base, buildings: [market] };
  const trader = {
    id: TRADER,
    components: { Settler: { tribe: 1, jobType: JOB_TRADER }, Owner: { player: HUMAN_PLAYER } },
  };
  const rowBeside = (...houses: ReturnType<typeof buildingEntity>[]) =>
    workplaceRow(ctx, snapshotOf([trader, ...houses]), trader, null, true, false);
  expect(rowBeside()).toBeNull();
  expect(rowBeside(buildingEntity(MARKET_HOUSE, house.typeId))).toMatchObject({ target: null, assign: true });
});
