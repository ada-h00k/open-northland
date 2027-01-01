import { VEHICLE_HANDCART, VEHICLE_SHIP_SMALL } from '@open-northland/content/catalog/ids/index';
import { JOB_TRADER } from '@open-northland/content/catalog/jobs';
import { ONE } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { expect, it } from 'vitest';
import { vehicleRow } from '../../../../src/hud/details-panel/model/settler-vehicle.js';
import { buildingEntity, sandboxCtx, snapshotOf } from '../../../support/sandbox.js';

const TRADER = 1;
const SHIP = 2;
const CART = 3;

const vehicle = (id: number, vehicleType: number) => ({
  id,
  components: {
    Vehicle: { vehicleType, tribe: 1, passengers: [], vehicles: [], carrier: null, hauler: TRADER },
    Owner: { player: HUMAN_PLAYER },
    Position: { x: ONE, y: ONE },
  },
});

/** The trader aboard the small ship with its handcart; `pinned` pins the ship to its route. */
function rowOf(pinned: boolean) {
  const trader = {
    id: TRADER,
    components: {
      Settler: { tribe: 1, jobType: JOB_TRADER },
      Owner: { player: HUMAN_PLAYER },
      Rider: { vehicle: SHIP },
      HaulingCart: { vehicle: CART, taken: true },
      ...(pinned ? { TradeShip: { vehicle: SHIP } } : {}),
    },
  };
  const snapshot = snapshotOf([trader, vehicle(SHIP, VEHICLE_SHIP_SMALL), vehicle(CART, VEHICLE_HANDCART)]);
  return vehicleRow(sandboxCtx(), snapshot, trader, 'worker', true);
}

it('shows the cart with no remove in the Vehicle row while the trader rides its pinned ship', () => {
  const row = rowOf(true);
  expect(row?.target?.id).toBe(CART);
  expect(row?.remove).toBeNull();
});

it('shows a ship the trader rides but has not pinned, with its remove', () => {
  const row = rowOf(false);
  expect(row?.target?.id).toBe(SHIP);
  expect(row?.remove).toBe(true);
});

it('offers a trader a vehicle until he is posted at a market', () => {
  const MARKET_HOUSE = 4;
  const base = sandboxCtx();
  const [house] = base.buildings;
  if (house === undefined) throw new Error('no building in the sandbox content');
  const market = {
    purse: 100,
    pursePerPerson: 0,
    buyPct: 125,
    sellFloorPct: 40,
    buyCeilingPct: 250,
    recoverySeconds: 600,
    talkValue: 10,
    dealSeconds: 2,
    goods: [{ goodType: 1, value: 20, depth: 60, sellable: true }],
  };
  const ctx = { ...base, buildings: [{ ...house, market }] };
  const row = (components: Record<string, unknown>) => {
    const trader = {
      id: TRADER,
      components: {
        Settler: { tribe: 1, jobType: JOB_TRADER },
        Owner: { player: HUMAN_PLAYER },
        ...components,
      },
    };
    return vehicleRow(
      ctx,
      snapshotOf([trader, buildingEntity(MARKET_HOUSE, house.typeId)]),
      trader,
      'worker',
      true,
    );
  };
  expect(row({})?.target).toBeNull();
  expect(row({ JobAssignment: { workplace: MARKET_HOUSE } })).toBeNull();
});
