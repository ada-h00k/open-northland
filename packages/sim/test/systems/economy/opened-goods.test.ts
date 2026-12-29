import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Building,
  Carrying,
  JobAssignment,
  OpenedStock,
  openedDegreeAt,
  Position,
  Stockpile,
  setNeedsEnabled,
  setOpenedDegree,
  setStockAmount,
} from '../../../src/components/index.js';
import { type Fixed, fx, ONE, ZERO } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import { spillOverRings } from '../../../src/systems/settlers/atomics/effects/goods/piles.js';
import { pickupFromStore } from '../../../src/systems/settlers/atomics/effects/goods/transfer.js';
import { MAX_GROUND_STACK } from '../../../src/systems/stores/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassCellMap } from '../../fixtures/terrain.js';

/**
 * A part-used unit off a body, beside the whole ones: a heap and a shelf hold at most one, a carrier brings
 * it into a store, and what would use it up as a whole one passes it over. Which goods wear is no matter
 * here, so the fixture's wood stands in for one its sawmill also consumes.
 */

const WOOD = 1;
const CARRIER = 36;
const CARPENTER = 2;
const HEADQUARTERS = 1;
const SAWMILL = 2;
const VIKING = 1;
const RUN_TICKS = 1500;

/** The degree of use of a unit with `pct` percent left. */
const left = (pct: number): Fixed => fx.sub(ONE, fx.div(fx.fromInt(pct), fx.fromInt(100)));
const leftPct = (degreeOfUse: Fixed): number => Math.round(fx.toFloat(fx.sub(ONE, degreeOfUse)) * 100);

function newSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassCellMap(14, 4) });
  setNeedsEnabled(sim.world, false);
  return sim;
}

function houseAt(sim: Simulation, x: number, buildingType: number, wood = 0): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(1) });
  sim.world.add(e, Building, { ...standingHouse(sim.content, buildingType, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Stockpile, { amounts: new Map([[WOOD, wood]]) });
  return e;
}

function workerAt(sim: Simulation, x: number, jobType: number, workplace: Entity): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(1) });
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType,
    hunger: ZERO,
    fatigue: ZERO,
    piety: ZERO,
    enjoyment: ZERO,
  });
  sim.world.add(e, JobAssignment, { workplace });
  return e;
}

/** Heap `amount` wood on cell (x, 1), one unit of it with `openedPct` percent left. */
function heapAt(sim: Simulation, x: number, amount: number, openedPct: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(1) });
  sim.world.add(e, Stockpile, { amounts: new Map([[WOOD, amount]]) });
  setOpenedDegree(sim.world, e, WOOD, left(openedPct));
  return e;
}

const woodIn = (sim: Simulation, store: Entity): number =>
  sim.world.get(store, Stockpile).amounts.get(WOOD) ?? 0;

describe('a ground heap', () => {
  /** What lies on the ground, as `[units, percent left of the opened one or null]` per heap, after an opened
   *  unit with `droppedPct` left falls onto a heap of `amount` with `heldPct` left of its own. */
  function heapsAfterDrop(amount: number, heldPct: number | null, droppedPct: number) {
    const sim = newSim();
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    const at = terrain.nodeAt(8, 2);
    spillOverRings(
      sim.world,
      terrain,
      at,
      WOOD,
      amount,
      undefined,
      undefined,
      heldPct === null ? ZERO : left(heldPct),
    );
    spillOverRings(sim.world, terrain, at, WOOD, 1, undefined, undefined, left(droppedPct));
    expect(sim.checkInvariants()).toEqual([]);
    return [...sim.world.query(Stockpile, Position)].map((e) => {
      const degree = openedDegreeAt(sim.world, e, WOOD);
      return [woodIn(sim, e), degree === ZERO ? null : leftPct(degree)];
    });
  }

  it('takes a part-used unit beside the whole ones and joins it with its own', () => {
    expect(heapsAfterDrop(4, null, 60)).toEqual([[MAX_GROUND_STACK, 60]]);
    expect(heapsAfterDrop(4, 60, 70)).toEqual([[MAX_GROUND_STACK, 30]]);
    expect(heapsAfterDrop(4, 60, 50)).toEqual([[4, null]]);
    expect(heapsAfterDrop(2, 30, 40)).toEqual([[2, 70]]);
  });

  it('sends it to the next tile when full', () => {
    expect(heapsAfterDrop(MAX_GROUND_STACK, 60, 50)).toEqual([
      [MAX_GROUND_STACK, 60],
      [1, 50],
    ]);
  });
});

describe('a part-used unit in the economy', () => {
  it('goes into a store on a carrier, the whole units of its heap first', () => {
    const sim = newSim();
    const store = houseAt(sim, 2, HEADQUARTERS);
    const carrier = workerAt(sim, 3, CARRIER, store);
    const heap = heapAt(sim, 6, 2, 60);

    let firstLoad: number | undefined;
    for (let i = 0; i < RUN_TICKS && firstLoad === undefined; i++) {
      sim.step();
      const load = sim.world.tryGet(carrier, Carrying);
      if (load !== undefined) firstLoad = load.degreeOfUse ?? ZERO;
    }
    expect(firstLoad).toBe(ZERO);
    expect(leftPct(openedDegreeAt(sim.world, heap, WOOD))).toBe(60);

    sim.run(RUN_TICKS);
    expect(sim.world.isAlive(heap)).toBe(false);
    expect(woodIn(sim, store)).toBe(2);
    expect(leftPct(openedDegreeAt(sim.world, store, WOOD))).toBe(60);
    expect(sim.checkInvariants()).toEqual([]);
  });

  it('is no input: a workshop fetches the whole unit laid beside it and never the part-used one', () => {
    const sim = newSim();
    const store = houseAt(sim, 2, HEADQUARTERS, 1);
    setOpenedDegree(sim.world, store, WOOD, left(60));
    const mill = houseAt(sim, 8, SAWMILL);
    workerAt(sim, 7, CARPENTER, mill);

    sim.run(RUN_TICKS);
    expect([woodIn(sim, store), woodIn(sim, mill)]).toEqual([1, 0]);

    setStockAmount(sim.world, store, WOOD, 2);
    sim.run(RUN_TICKS);
    expect([woodIn(sim, store), woodIn(sim, mill)]).toEqual([1, 1]);
    expect(leftPct(openedDegreeAt(sim.world, store, WOOD))).toBe(60);
  });

  it('passes over a workshop that would use it up, though its shelf is the nearest', () => {
    const sim = newSim();
    const store = houseAt(sim, 12, HEADQUARTERS);
    const mill = houseAt(sim, 4, SAWMILL);
    const carpenter = workerAt(sim, 5, CARPENTER, mill);
    sim.world.add(carpenter, Carrying, { goodType: WOOD, amount: 1, degreeOfUse: left(60) });

    sim.run(RUN_TICKS);

    expect(woodIn(sim, mill)).toBe(0);
    expect(leftPct(openedDegreeAt(sim.world, store, WOOD))).toBe(60);
  });

  it('stays where it lies when the last whole unit went to someone else first', () => {
    const sim = newSim();
    const heap = heapAt(sim, 6, 1, 60);
    const lifter = workerAt(sim, 6, CARRIER, houseAt(sim, 2, SAWMILL));
    pickupFromStore(sim.world, ctxOf(sim), lifter, heap, WOOD, 1);
    expect(sim.world.has(lifter, Carrying)).toBe(false);
    expect(woodIn(sim, heap)).toBe(1);
    pickupFromStore(sim.world, ctxOf(sim), lifter, heap, WOOD, 1, true);
    expect(leftPct(sim.world.get(lifter, Carrying).degreeOfUse ?? ZERO)).toBe(60);
  });

  it('is set down by a worker no store can take it from', () => {
    const sim = newSim();
    const mill = houseAt(sim, 4, SAWMILL);
    const carpenter = workerAt(sim, 5, CARPENTER, mill);
    sim.world.add(carpenter, Carrying, { goodType: WOOD, amount: 1, degreeOfUse: left(60) });

    sim.run(RUN_TICKS);

    expect(sim.world.has(carpenter, Carrying)).toBe(false);
    expect([...sim.world.query(OpenedStock)].map((e) => [e === mill, woodIn(sim, e)])).toEqual([[false, 1]]);
  });

  it('is forgotten once its good is gone from the store', () => {
    const sim = newSim();
    const store = houseAt(sim, 2, HEADQUARTERS, 1);
    setOpenedDegree(sim.world, store, WOOD, left(60));
    setStockAmount(sim.world, store, WOOD, 0);
    expect(openedDegreeAt(sim.world, store, WOOD)).toBe(ZERO);
  });
});
