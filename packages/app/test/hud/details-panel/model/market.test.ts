import { JOB_TRADER } from '@open-northland/content/catalog/jobs';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { expect, it } from 'vitest';
import { dealUnderway } from '../../../../src/hud/details-panel/model/market.js';
import { snapshotOf } from '../../../support/sandbox.js';

const BAZAAR = 1;
const MERCHANT = 2;

const merchant = (components: Record<string, unknown>) =>
  snapshotOf([
    {
      id: MERCHANT,
      components: {
        Settler: { tribe: 1, jobType: JOB_TRADER },
        Owner: { player: HUMAN_PLAYER },
        JobAssignment: { workplace: BAZAAR },
        ...components,
      },
    },
  ]);

it('sees a market trading while a merchant talks a deal over, with a customer or alone', () => {
  const customer = { partner: 3, talking: true, speaks: true };
  expect(dealUnderway(merchant({}), BAZAAR)).toBe(false);
  expect(dealUnderway(merchant({ Chat: { ...customer, seeker: true, kind: 'pastime' } }), BAZAAR)).toBe(
    false,
  );
  expect(dealUnderway(merchant({ Chat: { ...customer, seeker: true, kind: 'deal' } }), BAZAAR)).toBe(true);
  expect(dealUnderway(merchant({ CurrentAtomic: { effect: { kind: 'marketDeal' } } }), BAZAAR)).toBe(true);
});
