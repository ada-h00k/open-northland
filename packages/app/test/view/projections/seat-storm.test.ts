import { ONE } from '@open-northland/sim';
import { expect, it } from 'vitest';
import { snapshotOf } from '../../../../world/test/support/snapshot.js';
import { stormStillReady } from '../../../src/view/projections/index.js';

const PLAYER = 0;
const RIVAL = 1;
const PYRAMID = 1;
const CHARGE_FULL = 25;

const pyramid = (charge: number, player = PLAYER, components = {}) =>
  snapshotOf([
    {
      id: PYRAMID,
      components: {
        Building: { buildingType: 60, tribe: 5, built: ONE, level: 0 },
        Owner: { player },
        StormCharge: { amount: charge },
        ...components,
      },
    },
  ]);

it('ends a storm once its house is gone, lost or out of charge', () => {
  const ready = (world: ReturnType<typeof snapshotOf>): boolean =>
    stormStillReady(world, PLAYER, PYRAMID, CHARGE_FULL);
  expect(ready(pyramid(CHARGE_FULL))).toBe(true);
  expect(ready(pyramid(CHARGE_FULL - 1))).toBe(false);
  expect(ready(pyramid(CHARGE_FULL, RIVAL))).toBe(false);
  expect(ready(snapshotOf([]))).toBe(false);
});
