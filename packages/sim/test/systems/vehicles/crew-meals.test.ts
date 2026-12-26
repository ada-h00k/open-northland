import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Health,
  isAwayForMeal,
  MealBreak,
  MissionBehaviour,
  Position,
  Settler,
  SettlerNeeds,
  seatPassenger,
  Vehicle,
  VehicleDrive,
  vehicleCommander,
  vehiclePassengers,
} from '../../../src/components/index.js';
import { type Fixed, fx, ONE, ZERO } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  type HalfCellNode,
  nodeOfPosition,
  parseSaveGame,
  playerCommand,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../src/index.js';
import { hexDistance } from '../../../src/nav/halfcell.js';
import {
  NEED_CRITICAL_THRESHOLD,
  NEED_DRIVE_THRESHOLD,
  needLevel,
} from '../../../src/systems/lifecycle/needs/index.js';
import { boardRider, createVehicle } from '../../../src/systems/vehicles/index.js';
import { placing } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { needsOf, setNeeds } from '../../fixtures/settler.js';
import { waterColumnMap } from '../../fixtures/terrain.js';

/** docs/formats/VEHICLES.md "Crew": a siege engine seats two, drives faster with both aboard, and they eat
 *  by turns, the one aboard driving on, while a lone driver stops, eats and goes on. */

const VIKING = 1;
const P0 = 0;
const CATAPULT = 5;
const SHIP_SMALL = 3;
const SOLDIER = 31;
const FOOD_SIMPLE = 3;
const HEADQUARTERS = 1;
const STORE_FOOD = 40;
const MAP_W = 70;
const MAP_H = 20;
const WATER_COLUMN = 60;
const SHIP_X = WATER_COLUMN * 2;
const ROW = 10;
const CATAPULT_X = 30;
const STORE_X = 20;
const FAR_X = 100;
const NEAR_X = 44;
const FULL_CREW_PCT = 115;
/** Long enough for a man to step out, eat until sated beside the store and walk back. */
const MEAL_TICKS = 1500;
/** The pace of a seat that keeps repeating its order. */
const REPEAT_TICKS = 10;

function sim(needs = true): Simulation {
  const s = new Simulation({
    seed: 5,
    content: testContent(),
    map: waterColumnMap(MAP_W, MAP_H, WATER_COLUMN),
  });
  s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: needs });
  s.step();
  return s;
}

function vehicle(s: Simulation, vehicleType: number, x: number): Entity {
  const e = createVehicle(s.world, ctxOf(s), { vehicleType, x, y: ROW, tribe: VIKING, owner: P0 });
  if (e === null) throw new Error(`vehicle type ${vehicleType} not in the fixture`);
  return e;
}

function soldier(s: Simulation, x = CATAPULT_X, y = ROW + 6): Entity {
  s.enqueueSetup({ kind: 'spawnSettler', jobType: SOLDIER, x, y, tribe: VIKING, owner: P0 });
  s.step();
  const e = [...s.world.query(Settler)].at(-1);
  if (e === undefined) throw new Error('no soldier');
  return e;
}

/** A catapult with `count` men inside, the first in command. */
function manned(s: Simulation, count: number): { catapult: Entity; crew: Entity[] } {
  const catapult = vehicle(s, CATAPULT, CATAPULT_X);
  const crew: Entity[] = [];
  for (let i = 0; i < count; i++) {
    const e = soldier(s);
    if (!seatPassenger(s.world, catapult, e)) throw new Error('no seat');
    boardRider(s.world, e, catapult);
    crew.push(e);
  }
  return { catapult, crew };
}

function store(s: Simulation): void {
  s.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(s.content, HEADQUARTERS, VIKING),
    x: STORE_X,
    y: ROW,
    owner: P0,
    force: true,
    initialGoods: [{ good: FOOD_SIMPLE, amount: STORE_FOOD }],
  });
  s.step();
}

function starve(s: Simulation, e: Entity, hunger: Fixed = NEED_CRITICAL_THRESHOLD): void {
  setNeeds(s, e, { hunger, fatigue: ZERO, enjoyment: ZERO });
}

function goto(s: Simulation, catapult: Entity, x: number): void {
  s.enqueue(playerCommand(P0, { kind: 'moveVehicle', vehicle: catapult, x, y: ROW }));
}

function at(s: Simulation, e: Entity): HalfCellNode {
  const p = s.world.get(e, Position);
  return nodeOfPosition(p.x, p.y);
}

const inside = (s: Simulation, e: Entity): boolean => !s.world.has(e, Position);
const hungerOf = (s: Simulation, e: Entity): Fixed =>
  needLevel(s.world.get(e, SettlerNeeds), 'hunger', s.tick);

function runUntil(s: Simulation, done: () => boolean, limit = MEAL_TICKS): number {
  let ticks = 0;
  while (!done() && ticks < limit) {
    s.step();
    ticks++;
  }
  expect(done()).toBe(true);
  return ticks;
}

describe('a siege engine crew', () => {
  it('seats two of a group, one of whom is enough to drive', () => {
    const s = sim(false);
    const catapult = vehicle(s, CATAPULT, CATAPULT_X);
    const men = [soldier(s, 30, 16), soldier(s, 32, 16), soldier(s, 34, 16)];
    const members = men.map((entity) => ({ entity }));
    s.enqueue(playerCommand(P0, { kind: 'attachToVehicleGroup', vehicle: catapult, members }));
    runUntil(s, () => vehiclePassengers(s.world.get(catapult, Vehicle)).filter((q) => q.inside).length === 2);
    expect(men.filter((e) => !inside(s, e))).toHaveLength(1);

    const lone = sim(false);
    const { catapult: driven } = manned(lone, 1);
    goto(lone, driven, NEAR_X);
    runUntil(lone, () => at(lone, driven).hx === NEAR_X);
  });

  it('goes on, and obeys a new order at once, while a second man is on his way to it', () => {
    const s = sim(false);
    const { catapult } = manned(s, 1);
    goto(s, catapult, FAR_X);
    s.run(REPEAT_TICKS);
    const second = soldier(s);
    s.enqueue(playerCommand(P0, { kind: 'attachToVehicle', entity: second, vehicle: catapult }));
    goto(s, catapult, FAR_X - 4);
    runUntil(s, () => {
      expect(s.world.has(catapult, VehicleDrive)).toBe(true);
      return inside(s, second);
    });
    runUntil(s, () => at(s, catapult).hx === FAR_X - 4);
  });

  it('drives faster with both men aboard', () => {
    const ticksFor = (men: number): number => {
      const s = sim(false);
      const { catapult } = manned(s, men);
      goto(s, catapult, FAR_X);
      return runUntil(s, () => !s.world.has(catapult, VehicleDrive) && at(s, catapult).hx === FAR_X);
    };
    const [one, two] = [ticksFor(1), ticksFor(2)];
    expect((one * 100) / two).toBeGreaterThan(FULL_CREW_PCT - 2);
    expect((one * 100) / two).toBeLessThan(FULL_CREW_PCT + 2);
  });

  it('grows hungry aboard and nothing else', () => {
    const s = sim();
    const { crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    setNeeds(s, driver, { hunger: ZERO, fatigue: ZERO, enjoyment: ZERO });
    s.run(MEAL_TICKS);
    const needs = needsOf(s, driver);
    expect(needs.hunger).toBeGreaterThan(ZERO);
    expect([needs.fatigue, needs.enjoyment]).toEqual([ZERO, ZERO]);
  });

  it('drives on under the second man while the first eats, one at a time', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 2);
    const [first, second] = crew as [Entity, Entity];
    goto(s, catapult, FAR_X);
    s.step();
    starve(s, first);
    starve(s, second);
    runUntil(s, () => !inside(s, first) || !inside(s, second));
    const out = inside(s, first) ? second : first;
    const helm = out === first ? second : first;
    expect(vehicleCommander(s.world.get(catapult, Vehicle))).toBe(helm);
    const left = at(s, catapult).hx;
    // An order given meanwhile starts with the man aboard and leaves the eater to his meal.
    goto(s, catapult, FAR_X - 4);
    s.step();
    expect(s.world.has(catapult, VehicleDrive)).toBe(true);
    expect(s.world.has(out, MealBreak)).toBe(true);
    runUntil(s, () => {
      expect(s.world.get(catapult, Vehicle).task).toBe('none');
      expect(inside(s, helm)).toBe(true);
      return inside(s, out);
    });
    expect(at(s, catapult).hx).toBeGreaterThan(left);
    expect(hungerOf(s, out)).toBeLessThan(NEED_DRIVE_THRESHOLD);
    runUntil(s, () => hungerOf(s, helm) < NEED_DRIVE_THRESHOLD && inside(s, helm), 2 * MEAL_TICKS);
    runUntil(s, () => !s.world.has(catapult, VehicleDrive));
    expect(at(s, catapult).hx).toBe(FAR_X - 4);
  });

  it('stops for a lone driver’s meal and goes on once he is back', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    goto(s, catapult, FAR_X);
    s.step();
    starve(s, driver);
    runUntil(s, () => !inside(s, driver));
    expect(s.world.get(catapult, Vehicle).heldGoal?.hx).toBe(FAR_X);
    runUntil(s, () => !s.world.has(catapult, VehicleDrive));
    const stopped = at(s, catapult);
    runUntil(s, () => {
      expect(hexDistance(at(s, catapult), stopped)).toBe(0);
      return inside(s, driver);
    });
    expect(hungerOf(s, driver)).toBeLessThan(NEED_DRIVE_THRESHOLD);
    runUntil(s, () => at(s, catapult).hx === FAR_X, 2 * MEAL_TICKS);
  });

  it('keeps the goto of a lone driver who steps out over another vehicle', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    const parked = vehicle(s, CATAPULT, CATAPULT_X + 2);
    s.world.mut(parked, Position).x = s.world.get(catapult, Position).x;
    goto(s, catapult, FAR_X);
    s.step();
    starve(s, driver);
    runUntil(s, () => !inside(s, driver));
    runUntil(s, () => !s.world.has(catapult, VehicleDrive));
    expect(s.world.get(catapult, Vehicle).heldGoal?.hx).toBe(FAR_X);
    runUntil(s, () => at(s, catapult).hx === FAR_X, 3 * MEAL_TICKS);
  });

  it('goes on with the driver back from his meal and leaves a new second man to catch up', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    goto(s, catapult, FAR_X);
    s.step();
    starve(s, driver);
    runUntil(s, () => !inside(s, driver));
    const second = soldier(s, 2, ROW);
    s.enqueue(playerCommand(P0, { kind: 'attachToVehicle', entity: second, vehicle: catapult }));
    runUntil(s, () => inside(s, driver));
    expect(inside(s, second)).toBe(false);
    s.run(2);
    expect(s.world.has(catapult, VehicleDrive)).toBe(true);
  });

  it('leaves the bars of a man a script controls still, as he never steps out to eat', () => {
    const s = sim();
    const { crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    s.world.add(driver, MissionBehaviour, { flags: MISSION_BEHAVIOUR.NOT_CONTROLLABLE });
    starve(s, driver);
    s.run(MEAL_TICKS);
    expect(needsOf(s, driver).hunger).toBe(NEED_CRITICAL_THRESHOLD);
    expect(inside(s, driver)).toBe(true);
  });

  it('feeds a lone driver whose orders are repeated without end, and obeys the last of them', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    starve(s, driver, ONE);
    for (let i = 0; i < MEAL_TICKS / REPEAT_TICKS; i++) {
      if (i % 2 === 0) goto(s, catapult, NEAR_X + (i % 3));
      else s.enqueue(playerCommand(P0, { kind: 'moveUnit', entity: driver, x: NEAR_X, y: ROW }));
      s.run(REPEAT_TICKS);
    }
    expect(hungerOf(s, driver)).toBeLessThan(NEED_DRIVE_THRESHOLD);
    const { hitpoints, max } = s.world.get(driver, Health);
    expect(hitpoints).toBe(max);
    goto(s, catapult, FAR_X);
    runUntil(s, () => at(s, catapult).hx === FAR_X, 2 * MEAL_TICKS);
  });

  it('keeps the lone driver aboard while there is nothing to eat', () => {
    const s = sim();
    const { catapult, crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    starve(s, driver, fx.sub(ONE, fx.div(fx.fromInt(1), fx.fromInt(20))));
    goto(s, catapult, FAR_X);
    runUntil(s, () => {
      expect(inside(s, driver)).toBe(true);
      return at(s, catapult).hx === FAR_X;
    });
  });

  it('starves aboard with nothing to eat, a match restored from a save alike', () => {
    const s = sim();
    const { crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    starve(s, driver, fx.sub(ONE, fx.div(ONE, fx.fromInt(50))));
    runUntil(s, () => s.world.get(driver, SettlerNeeds).hunger === ONE);
    const save = serializeSaveGame(exportSaveGame(s));
    const map = waterColumnMap(MAP_W, MAP_H, WATER_COLUMN);
    const restored = restoreSimulation(parseSaveGame(JSON.parse(save)), { content: testContent(), map });
    for (let i = 0; i < MEAL_TICKS; i += REPEAT_TICKS) {
      s.run(REPEAT_TICKS);
      restored.run(REPEAT_TICKS);
      expect(restored.hashState()).toBe(s.hashState());
    }
    const { hitpoints, max } = s.world.get(driver, Health);
    expect(hitpoints).toBeLessThan(max);
  });

  it('eats by itself under a computer seat whose map AI, and with it the refill, is off', () => {
    const s = sim();
    store(s);
    const { crew } = manned(s, 1);
    const [driver] = crew as [Entity];
    const off = { computerEnabled: false, mapAiEnabled: false };
    s.enqueueSetup({ kind: 'setAiControl', player: P0, enabled: true, ...off });
    s.step();
    starve(s, driver);
    runUntil(s, () => !inside(s, driver));
    runUntil(s, () => inside(s, driver) && hungerOf(s, driver) < NEED_DRIVE_THRESHOLD);
  });

  it('loads into a ship once the man who is out has eaten and come back', () => {
    const s = sim();
    store(s);
    const { catapult, crew } = manned(s, 2);
    const ship = vehicle(s, SHIP_SMALL, SHIP_X);
    const [first] = crew as [Entity];
    starve(s, first);
    runUntil(s, () => isAwayForMeal(s.world, first));
    s.enqueue(playerCommand(P0, { kind: 'loadIntoVehicle', vehicle: catapult, carrier: ship }));
    s.step();
    expect(s.world.has(first, MealBreak)).toBe(true);
    runUntil(s, () => !s.world.has(catapult, Position), 3 * MEAL_TICKS);
    expect(crew.every((e) => inside(s, e))).toBe(true);
    // Aboard the ship nobody can step out, so nobody grows hungry.
    const before = hungerOf(s, first);
    s.run(MEAL_TICKS);
    expect(hungerOf(s, first)).toBe(before);
  });
});
