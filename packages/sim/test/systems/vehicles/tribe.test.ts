import { describe, expect, it } from 'vitest';
import { Health, Settler, seatPassenger, Vehicle, vehicleCommander } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { halfCellMapFromCells, Simulation } from '../../../src/index.js';
import { createVehicle } from '../../../src/systems/vehicles/index.js';
import { retribeVehicle } from '../../../src/systems/vehicles/tribe.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';

/** A warship handed to another people mid-game takes the seats and the pool that people builds it with. */

const VIKING = 1;
const FRANK = 2;
const P0 = 0;
const SHIP_SMALL = 3;
const SCOUT = 27;
const GRASS = 0;
const WATER = 1;
const MAP_W = 16;
const MAP_H = 8;
/** Cells 4..11 are water: node columns 8..23. */
const WATER_FROM = 4;
const WATER_TO = 12;
const SEA_X = 16;
const SEA_Y = 8;
const SHORE_X = 2;
/** The viking warship here: sturdier and roomier than the type. */
const DRAKKAR = { hitpointsPct: 125, passengerSlots: 29 } as const;
const PERCENT = 100;
const HALF = 2;

function drakkarSim(): Simulation {
  const content = testContent();
  const vehicles = content.vehicles.map((row) =>
    row.typeId === SHIP_SMALL ? { ...row, tribes: { [String(VIKING)]: DRAKKAR } } : row,
  );
  const typeIds = new Array<number>(MAP_W * MAP_H).fill(GRASS);
  for (let row = 0; row < MAP_H; row++) {
    for (let col = WATER_FROM; col < WATER_TO; col++) typeIds[row * MAP_W + col] = WATER;
  }
  const map = halfCellMapFromCells({ width: MAP_W, height: MAP_H, typeIds });
  const s = new Simulation({ seed: 7, content: { ...content, vehicles }, map });
  s.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  return s;
}

function warship(s: Simulation, tribe: number): Entity {
  const ship = createVehicle(s.world, ctxOf(s), {
    vehicleType: SHIP_SMALL,
    x: SEA_X,
    y: SEA_Y,
    tribe,
    owner: P0,
  });
  if (ship === null) throw new Error('warship missing');
  return ship;
}

/** Seat `count` scouts: the first commands, the rest take the first ordinary slots. */
function seatScouts(s: Simulation, ship: Entity, count: number): void {
  for (let i = 0; i < count; i++) {
    s.enqueueSetup({ kind: 'spawnSettler', jobType: SCOUT, x: SHORE_X, y: SEA_Y, tribe: VIKING, owner: P0 });
    s.step();
    const scout = [...s.world.query(Settler)].at(-1);
    if (scout === undefined || !seatPassenger(s.world, ship, scout)) throw new Error('no seat');
  }
}

describe('retribeVehicle', () => {
  const type = testContent().vehicles.find((row) => row.typeId === SHIP_SMALL);
  if (type === undefined) throw new Error('warship row missing');
  const drakkarHitpoints = (type.hitpoints * DRAKKAR.hitpointsPct) / PERCENT;

  it("takes the chosen people's seats and pool, keeping its riders and its health fraction", () => {
    const s = drakkarSim();
    const ship = warship(s, FRANK);
    seatScouts(s, ship, 1);
    const commander = vehicleCommander(s.world.get(ship, Vehicle));
    s.world.mut(ship, Health).hitpoints = type.hitpoints / HALF;
    retribeVehicle(s.world, ctxOf(s), ship, VIKING);
    const state = s.world.get(ship, Vehicle);
    expect(state.tribe).toBe(VIKING);
    expect(state.passengers).toHaveLength(DRAKKAR.passengerSlots + 1);
    expect(commander).not.toBeNull();
    expect(vehicleCommander(state)).toBe(commander);
    expect(s.world.get(ship, Health)).toMatchObject({
      max: drakkarHitpoints,
      hitpoints: drakkarHitpoints / HALF,
    });
  });

  it('keeps its seats while a rider sits past the chosen people’s, and its pool still shrinks', () => {
    const s = drakkarSim();
    const full = warship(s, VIKING);
    // The commander and one rider past the type's last ordinary slot.
    seatScouts(s, full, type.passengerSlots + 2);
    retribeVehicle(s.world, ctxOf(s), full, FRANK);
    expect(s.world.get(full, Vehicle).passengers).toHaveLength(DRAKKAR.passengerSlots + 1);
    expect(s.world.get(full, Health).max).toBe(type.hitpoints);

    const light = warship(s, VIKING);
    seatScouts(s, light, 1);
    retribeVehicle(s.world, ctxOf(s), light, FRANK);
    expect(s.world.get(light, Vehicle).passengers).toHaveLength(type.passengerSlots + 1);
  });
});
