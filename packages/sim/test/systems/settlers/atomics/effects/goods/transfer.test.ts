import { describe, expect, it } from 'vitest';
import { Carrying, Owner, PickupClaim, Stockpile } from '../../../../../../src/components/index.js';
import type { Entity } from '../../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../../src/index.js';
import { pickupBend } from '../../../../../../src/systems/settlers/atomics/effects/goods/transfer.js';
import {
  buildingAt,
  ctxOf,
  grassMap,
  settlerAt,
} from '../../../../economy/production/producer-supply/support.js';
import { CARRIER, utilityContent, WAREHOUSE, WATER } from '../../../../economy/production/utility-content.js';

const PLAYER = 0;
const MAP_WIDTH = 8;
/** A pair a nation's hands take, lifted a unit a bend. */
const PAIR = 2;
const STOCKED = 5;

function carrierAtWarehouse(water = STOCKED): { sim: Simulation; warehouse: Entity; carrier: Entity } {
  const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(MAP_WIDTH, 1) });
  const warehouse = buildingAt(sim, WAREHOUSE, 2, 0, [[WATER, water]]);
  const carrier = settlerAt(sim, 2, 0, CARRIER);
  sim.world.add(warehouse, Owner, { player: PLAYER });
  sim.world.add(carrier, Owner, { player: PLAYER });
  return { sim, warehouse, carrier };
}

/** One bend of `carrier`'s pickup of `amount` water off `warehouse`, holding a claim of `claimed`. */
function bend(
  { sim, warehouse, carrier }: ReturnType<typeof carrierAtWarehouse>,
  amount: number,
  claimed: number,
  bendAgain = true,
): number {
  sim.world.add(carrier, PickupClaim, { source: warehouse, goodType: WATER, amount: claimed });
  return pickupBend(sim.world, ctxOf(sim), carrier, warehouse, WATER, amount, bendAgain);
}

const waterIn = (sim: Simulation, warehouse: Entity): number =>
  sim.world.get(warehouse, Stockpile).amounts.get(WATER) ?? 0;

describe('a pickup bend', () => {
  it('lifts one unit and bends again for the claimed rest, the claim shrinking by the unit', () => {
    const at = carrierAtWarehouse();
    expect(bend(at, PAIR, PAIR)).toBe(PAIR - 1);
    expect(at.sim.world.get(at.carrier, Carrying)).toEqual({ goodType: WATER, amount: 1 });
    expect(at.sim.world.get(at.carrier, PickupClaim).amount).toBe(PAIR - 1);
    expect(waterIn(at.sim, at.warehouse)).toBe(STOCKED - 1);
  });

  it('never bends for a unit its claim does not hold, which another settler may have', () => {
    const at = carrierAtWarehouse(PAIR);
    expect(bend(at, PAIR, 1)).toBe(0);
    expect(at.sim.world.get(at.carrier, Carrying).amount).toBe(1);
    expect(at.sim.world.has(at.carrier, PickupClaim)).toBe(false);
    expect(waterIn(at.sim, at.warehouse)).toBe(PAIR - 1);
  });

  it('bends again on the zero claim a self-filling house is fetched from', () => {
    const at = carrierAtWarehouse();
    expect(bend(at, PAIR, 0)).toBe(PAIR - 1);
    expect(at.sim.world.get(at.carrier, PickupClaim).amount).toBe(0);
  });

  it('ends after the bend when a parked order waits', () => {
    const at = carrierAtWarehouse();
    expect(bend(at, PAIR, PAIR, false)).toBe(0);
    expect(at.sim.world.get(at.carrier, Carrying).amount).toBe(1);
    expect(at.sim.world.has(at.carrier, PickupClaim)).toBe(false);
  });

  it('ends at the storage minimum, the unit below it left on the shelf', () => {
    const minimum = STOCKED - 1;
    const at = carrierAtWarehouse();
    at.sim.enqueueSetup({ kind: 'setStorageMinimum', player: PLAYER, goodType: WATER, amount: minimum });
    at.sim.step();
    expect(bend(at, PAIR, PAIR)).toBe(0);
    expect(waterIn(at.sim, at.warehouse)).toBe(minimum);
    expect(at.sim.world.has(at.carrier, PickupClaim)).toBe(false);
  });
});
