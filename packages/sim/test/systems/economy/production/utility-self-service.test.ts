import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  BuildingOutput,
  Carrying,
  CurrentAtomic,
  MoveGoal,
  Owner,
  PickupClaim,
  Resting,
  Stockpile,
  SupplyRun,
  UnlimitedStock,
} from '../../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { plannerSystem } from '../../../../src/systems/index.js';
import { workStatus } from '../../../../src/systems/readviews/work-status.js';
import { pickupFromStore } from '../../../../src/systems/settlers/atomics/effects/goods/index.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import {
  buildingAt,
  cell,
  ctxOf,
  grassMap,
  PICKUP_ATOMIC,
  settlerAt,
  siteAt,
} from './producer-supply/support.js';
import {
  BAKERY,
  BREAD,
  BREWERY,
  CARRIER,
  CONSUMER_CAPACITY,
  HIVE,
  HONEY,
  OPERATOR,
  utilityContent,
  WAREHOUSE,
  WATER,
  WELL,
  WELL_PUMP_ATOMIC,
} from './utility-content.js';

// Self-filling houses (the well, the hive) keep their own shelf full with no worker, whoever takes from it.
// Consumers lift the ready unit off the shelf like any store's, and a carrier posted there takes it to the
// nearest recipe consumer with room before storage.

const waterIn = (sim: Simulation, store: Entity): number =>
  sim.world.get(store, Stockpile).amounts.get(WATER) ?? 0;

describe('self-filling houses refill their own stock', () => {
  it('fills its shelf before anybody plans, with nobody posted', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(3), map: grassMap(4, 1) });
    const well = buildingAt(sim, WELL, 1, 0);
    sim.step();
    expect(waterIn(sim, well)).toBe(3);
  });

  it('counts exactly the units taken as made, its shelf unchanged', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(8, 1) });
    const well = buildingAt(sim, WELL, 1, 0);
    sim.world.add(well, Owner, { player: 0 });
    const takers = [0, 1, 2].map((x) => settlerAt(sim, x, 0, OPERATOR));
    sim.step();
    const made = (): number =>
      sim.world.get(well, BuildingOutput).goods.find((good) => good.goodType === WATER)?.total ?? 0;
    const filled = made();

    for (const taker of takers) pickupFromStore(sim.world, ctxOf(sim), taker, well, WATER, 1);

    expect(takers.map((taker) => sim.world.get(taker, Carrying).amount)).toEqual([1, 1, 1]);
    expect(made() - filled).toBe(takers.length);
    expect(waterIn(sim, well)).toBe(1);
  });

  it('fills to its own shelf where the map lifts the stock limit', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(3), map: grassMap(4, 1) });
    const well = buildingAt(sim, WELL, 1, 0);
    sim.world.add(well, UnlimitedStock, {});
    sim.step();
    expect(waterIn(sim, well)).toBe(3);
  });

  it('does not fill a well still under construction', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(4, 1) });
    const site = siteAt(sim, WELL, 1, 0);
    for (let t = 0; t < 3 * TICKS_PER_SECOND; t++) sim.step();
    expect(waterIn(sim, site)).toBe(0);
  });
});

describe('consumers lift a self-filling house’s ready unit', () => {
  it('ranks sources from the workplace, not from where the worker stands', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(16, 1) });
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    buildingAt(sim, WAREHOUSE, 4, 0, [[WATER, 1]]);
    buildingAt(sim, WAREHOUSE, 14, 0, [[WATER, 1]]);
    const baker = settlerAt(sim, 13, 0, OPERATOR, bakery); // beside the far store

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(baker, MoveGoal).cell).toBe(cell(sim, 4, 0));
  });

  it('lifts the water off the well with the pump action', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(8, 1) });
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    const well = buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    const baker = settlerAt(sim, 2, 0, OPERATOR, bakery); // standing on the well

    plannerSystem(sim.world, ctxOf(sim));

    const atomic = sim.world.get(baker, CurrentAtomic);
    expect(atomic.effect).toEqual({ kind: 'pickup', goodType: WATER, amount: 1, from: well });
    expect(atomic.atomicId).toBe(WELL_PUMP_ATOMIC);
  });

  it('lifts a unit off an ordinary store with the generic pick-up', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(8, 1) });
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    const warehouse = buildingAt(sim, WAREHOUSE, 2, 0, [[WATER, 1]]);
    const baker = settlerAt(sim, 2, 0, OPERATOR, bakery); // standing on the warehouse

    plannerSystem(sim.world, ctxOf(sim));

    const atomic = sim.world.get(baker, CurrentAtomic);
    expect(atomic.effect).toEqual({ kind: 'pickup', goodType: WATER, amount: 1, from: warehouse });
    expect(atomic.atomicId).toBe(PICKUP_ATOMIC);
  });

  it('leaves the brewery’s water reserve alone and fetches from storage instead', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(8, 1) });
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    const brewery = buildingAt(sim, BREWERY, 1, 0, [[WATER, 5]]); // a rival consumer's own water, next door
    buildingAt(sim, WAREHOUSE, 6, 0, [[WATER, 5]]);
    const baker = settlerAt(sim, 0, 0, OPERATOR, bakery);

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(baker, MoveGoal).cell).toBe(cell(sim, 6, 0));
    expect(waterIn(sim, brewery)).toBe(5);
  });

  it('end to end: an UNSTAFFED well feeds the bakery', () => {
    const sim = new Simulation({ seed: 2, content: utilityContent(), map: grassMap(6, 1) });
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    buildingAt(sim, WELL, 1, 0); // built, but nobody is ever posted to it
    settlerAt(sim, 0, 0, OPERATOR, bakery);

    let bread = 0;
    for (let i = 0; i < 200; i++) {
      sim.step();
      for (const ev of sim.events.current())
        if (ev.kind === 'goodProduced' && ev.goodType === BREAD) bread += ev.amount;
    }

    expect(bread).toBeGreaterThan(0);
  });
});

/** The brewery fixture staffed with two operators, so two brewers fetch for it at once. */
function twoBrewerContent(): ContentSet {
  const base = utilityContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: base.buildings.map((b) =>
        b.typeId === BREWERY ? { ...b, workers: [{ jobType: OPERATOR, count: 2 }] } : b,
      ),
    }),
  );
}

describe('claims at a self-filling house', () => {
  it('a far carrier claiming the well’s unit keeps it from no baker beside it', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(16, 1) });
    const well = buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    const bakery = buildingAt(sim, BAKERY, 0, 0);
    // Planned first: the well's own carrier, far off, sets out to haul a unit away.
    const carrier = settlerAt(sim, 15, 0, CARRIER, well);
    const baker = settlerAt(sim, 2, 0, OPERATOR, bakery); // on the well
    for (const e of [well, bakery, carrier, baker]) sim.world.add(e, Owner, { player: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(carrier, MoveGoal).cell).toBe(cell(sim, 2, 0));
    expect(sim.world.get(carrier, PickupClaim)).toEqual({ source: well, goodType: WATER, amount: 1 });
    expect(sim.world.get(baker, CurrentAtomic).effect).toEqual({
      kind: 'pickup',
      goodType: WATER,
      amount: 1,
      from: well,
    });
  });

  it('two warehouse carriers in one pass: only the first claims the well’s one unit', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(16, 1) });
    const well = buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    const warehouse = buildingAt(sim, WAREHOUSE, 14, 0);
    const first = settlerAt(sim, 10, 0, CARRIER, warehouse);
    const second = settlerAt(sim, 12, 0, CARRIER, warehouse);
    for (const e of [well, warehouse, first, second]) sim.world.add(e, Owner, { player: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(first, MoveGoal).cell).toBe(cell(sim, 2, 0));
    expect(sim.world.get(first, PickupClaim)).toEqual({ source: well, goodType: WATER, amount: 1 });
    expect(sim.world.tryGet(second, PickupClaim)?.source).not.toBe(well);
    expect(sim.world.tryGet(second, MoveGoal)?.cell).not.toBe(cell(sim, 2, 0));
  });

  it('two brewers lifting at one hive at once both carry honey away', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(8, 1) });
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[WATER, 1]]);
    const hive = buildingAt(sim, HIVE, 3, 0);
    const brewers = [settlerAt(sim, 3, 0, OPERATOR, brewery), settlerAt(sim, 3, 0, OPERATOR, brewery)];

    sim.step();
    const clips = brewers.map((e) => sim.world.get(e, CurrentAtomic));
    expect(clips.map((clip) => clip.effect.kind)).toEqual(['pickup', 'pickup']);
    for (let t = 0; t < (clips[0]?.duration ?? 0); t++) {
      sim.step();
      expect(sim.world.get(hive, Stockpile).amounts.get(HONEY)).toBe(1);
    }

    expect(brewers.map((e) => sim.world.tryGet(e, Carrying)?.goodType)).toEqual([HONEY, HONEY]);
  });

  it('a fetcher at the hive takes its honey though the brewery came to lack water more meanwhile', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(12, 1) });
    // Honey is stocked and water is not, so a fresh pick at the hive's door would turn to the well.
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[HONEY, 1]]);
    const hive = buildingAt(sim, HIVE, 6, 0, [[HONEY, 1]]);
    buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    const brewer = settlerAt(sim, 6, 0, OPERATOR, brewery);
    sim.world.add(brewer, SupplyRun, { site: brewery, goodType: HONEY, amount: 1 });
    sim.world.add(brewer, PickupClaim, { source: hive, goodType: HONEY, amount: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(brewer, CurrentAtomic).effect).toEqual({
      kind: 'pickup',
      goodType: HONEY,
      amount: 1,
      from: hive,
    });
  });

  it('a fetcher takes nothing from a store no longer open to him', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(12, 1) });
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[WATER, 1]]);
    const store = buildingAt(sim, WAREHOUSE, 6, 0, [[HONEY, 1]]);
    const brewer = settlerAt(sim, 6, 0, OPERATOR, brewery);
    for (const e of [brewery, brewer]) sim.world.add(e, Owner, { player: 0 });
    sim.world.add(store, Owner, { player: 1 });
    sim.world.add(brewer, SupplyRun, { site: brewery, goodType: HONEY, amount: 1 });
    sim.world.add(brewer, PickupClaim, { source: store, goodType: HONEY, amount: 1 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.tryGet(brewer, CurrentAtomic)?.effect.kind).not.toBe('pickup');
  });

  it('a fetcher turned back on the way picks its errand afresh', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(12, 1) });
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[HONEY, 1]]);
    const hive = buildingAt(sim, HIVE, 6, 0, [[HONEY, 1]]);
    buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    const brewer = settlerAt(sim, 4, 0, OPERATOR, brewery);
    sim.world.add(brewer, SupplyRun, { site: brewery, goodType: HONEY, amount: 1 });
    sim.world.add(brewer, PickupClaim, { source: hive, goodType: HONEY, amount: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(brewer, SupplyRun).goodType).toBe(WATER);
  });

  it('names no input as missing while a colleague is on his way for it', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(12, 1) });
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[WATER, 1]]);
    const hive = buildingAt(sim, HIVE, 6, 0, [[HONEY, 1]]);
    const brewer = settlerAt(sim, 0, 0, OPERATOR, brewery);
    const colleague = settlerAt(sim, 3, 0, OPERATOR, brewery);
    expect(workStatus(sim.world, ctxOf(sim), brewer)).toMatchObject({
      kind: 'waitingInput',
      missingInputs: [{ goodType: HONEY }],
    });

    sim.world.add(colleague, SupplyRun, { site: brewery, goodType: HONEY, amount: 1 });
    sim.world.add(colleague, PickupClaim, { source: hive, goodType: HONEY, amount: 0 });
    expect(workStatus(sim.world, ctxOf(sim), brewer)).toBeUndefined();
  });

  it('a brewer with no seat fetches even while a colleague brings the same input', () => {
    const sim = new Simulation({ seed: 1, content: twoBrewerContent(), map: grassMap(12, 1) });
    const brewery = buildingAt(sim, BREWERY, 0, 0, [[WATER, 1]]);
    const warehouse = buildingAt(sim, WAREHOUSE, 6, 0, [[HONEY, 3]]);
    const colleague = settlerAt(sim, 3, 0, OPERATOR, brewery);
    sim.world.add(colleague, SupplyRun, { site: brewery, goodType: HONEY, amount: 1 });
    sim.world.add(colleague, PickupClaim, { source: warehouse, goodType: HONEY, amount: 1 });
    sim.world.add(colleague, MoveGoal, { cell: cell(sim, 6, 0) });
    const brewer = settlerAt(sim, 0, 0, OPERATOR, brewery);

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(brewer, SupplyRun)).toEqual({ site: brewery, goodType: HONEY, amount: 1 });
    expect(sim.world.has(brewer, Resting)).toBe(false);
  });
});

describe('a carrier posted at a self-filling house distributes its goods', () => {
  it('lifts the ready unit off its well with the pump action', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(6, 1) });
    const well = buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    buildingAt(sim, BAKERY, 0, 0);
    const porter = settlerAt(sim, 2, 0, CARRIER, well); // the well's posted carrier, on its door
    sim.world.add(porter, Owner, { player: 0 });
    sim.world.add(well, Owner, { player: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    const atomic = sim.world.get(porter, CurrentAtomic);
    expect(atomic.atomicId).toBe(WELL_PUMP_ATOMIC);
    expect(atomic.effect).toEqual({ kind: 'pickup', goodType: WATER, amount: 1, from: well });
  });

  it('routes the water to a nearby bakery before central storage', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(6, 1) });
    const well = buildingAt(sim, WELL, 5, 0);
    buildingAt(sim, BAKERY, 2, 0);
    buildingAt(sim, WAREHOUSE, 4, 0); // strictly NEARER than the bakery, so a plain store pick would win it
    const porter = settlerAt(sim, 5, 0, CARRIER, well);
    sim.world.add(porter, Carrying, { goodType: WATER, amount: 1 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(porter, MoveGoal).cell).toBe(cell(sim, 2, 0));
  });

  it('passes a full consumer by for the next one with room', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(8, 1) });
    const well = buildingAt(sim, WELL, 7, 0);
    buildingAt(sim, BREWERY, 5, 0, [[WATER, CONSUMER_CAPACITY]]); // the nearer consumer, full
    buildingAt(sim, BAKERY, 1, 0); // farther, with room
    const porter = settlerAt(sim, 7, 0, CARRIER, well);
    sim.world.add(porter, Carrying, { goodType: WATER, amount: 1 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(porter, MoveGoal).cell).toBe(cell(sim, 1, 0));
  });

  it('leaves the unit in the well when neither a consumer nor storage has room', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(6, 1) });
    const well = buildingAt(sim, WELL, 2, 0, [[WATER, 1]]);
    buildingAt(sim, BAKERY, 0, 0, [[WATER, CONSUMER_CAPACITY]]);
    const porter = settlerAt(sim, 2, 0, CARRIER, well);
    sim.world.add(porter, Owner, { player: 0 });
    sim.world.add(well, Owner, { player: 0 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.tryGet(porter, CurrentAtomic)?.effect.kind).not.toBe('pickup');
    expect(waterIn(sim, well)).toBe(1);
  });

  it('falls back to central storage when no consumer has room', () => {
    const sim = new Simulation({ seed: 1, content: utilityContent(), map: grassMap(6, 1) });
    const well = buildingAt(sim, WELL, 5, 0);
    buildingAt(sim, BAKERY, 2, 0, [[WATER, CONSUMER_CAPACITY]]);
    buildingAt(sim, WAREHOUSE, 4, 0);
    const porter = settlerAt(sim, 5, 0, CARRIER, well);
    sim.world.add(porter, Carrying, { goodType: WATER, amount: 1 });

    plannerSystem(sim.world, ctxOf(sim));

    expect(sim.world.get(porter, MoveGoal).cell).toBe(cell(sim, 4, 0));
  });
});
