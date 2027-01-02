import { describe, expect, it } from 'vitest';
import {
  Position,
  Settler,
  seatPassenger,
  Vehicle,
  VehicleDrive,
  VehicleRoute,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  COMPASS_POINTS,
  halfCellMapFromCells,
  nodeOfPosition,
  playerCommand,
  Simulation,
  type TerrainMap,
} from '../../../src/index.js';
import { type HalfCellNode, hexDistance } from '../../../src/nav/halfcell.js';
import { SHIP_PATIENCE_TICKS } from '../../../src/systems/vehicles/give-way.js';
import { SHIP_FULL_WAY } from '../../../src/systems/vehicles/helm.js';
import { type HullPose, hullPose, hullsTouch, waterX, waterY } from '../../../src/systems/vehicles/hull.js';
import { boardRider, createVehicle } from '../../../src/systems/vehicles/index.js';
import { HULL_GAP_NODES } from '../../../src/systems/vehicles/resting-hulls.js';
import { startVehicleRouteMarch } from '../../../src/systems/vehicles/route-march.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';

/**
 * How ships move: a hull has weight, so it gathers way, swings at a limited rate and comes about on an arc
 * (`systems/vehicles/helm.ts`, `sea-course.ts`), and ships keep clear of each other (`give-way.ts`).
 */

const VIKING = 1;
const P0 = 0;
const SHIP_SMALL = 3;
const SCOUT = 27;
const GRASS = 0;
const WATER = 1;
const MAP_CELLS = 60;
const SHORE = 2;
const EAST = 8;
const SOUTH = 16;
const WEST = 24;
const SAIL_LIMIT = 1200;

/** Open sea in a rim of land, or only the cells `water` leaves open. */
function seaMap(water: (row: number, col: number) => boolean = () => true): TerrainMap {
  const typeIds = new Array<number>(MAP_CELLS * MAP_CELLS).fill(GRASS);
  for (let row = SHORE; row < MAP_CELLS - SHORE; row++) {
    for (let col = SHORE; col < MAP_CELLS - SHORE; col++) {
      if (water(row, col)) typeIds[row * MAP_CELLS + col] = WATER;
    }
  }
  return halfCellMapFromCells({ width: MAP_CELLS, height: MAP_CELLS, typeIds });
}

const simOn = (map: TerrainMap): Simulation => new Simulation({ seed: 5, content: testContent(), map });
const node = (hx: number, hy: number): HalfCellNode => ({ hx, hy });

function crewedShip(s: Simulation, at: HalfCellNode, heading = EAST): Entity {
  const ship = createVehicle(s.world, ctxOf(s), {
    vehicleType: SHIP_SMALL,
    x: at.hx,
    y: at.hy,
    tribe: VIKING,
    owner: P0,
  });
  if (ship === null) throw new Error('ship not in the fixture');
  s.world.mut(ship, Vehicle).heading = heading;
  s.enqueueSetup({ kind: 'spawnSettler', jobType: SCOUT, x: 2, y: 2, tribe: VIKING, owner: P0 });
  s.step();
  const rider = [...s.world.query(Settler)].at(-1);
  if (rider === undefined || !seatPassenger(s.world, ship, rider)) throw new Error('no seat');
  boardRider(s.world, rider, ship);
  return ship;
}

function order(s: Simulation, ship: Entity, goal: HalfCellNode): void {
  s.enqueue(playerCommand(P0, { kind: 'moveVehicle', vehicle: ship, x: goal.hx, y: goal.hy }));
}

function anchorOf(s: Simulation, ship: Entity): HalfCellNode {
  const at = s.world.get(ship, Position);
  return nodeOfPosition(at.x, at.y);
}

const underWay = (s: Simulation, ships: readonly Entity[]): boolean =>
  ships.some((ship) => s.world.has(ship, VehicleDrive));

/** Step until every ship lies still, `each` after every tick; returns the ticks. */
function sailOut(s: Simulation, ships: readonly Entity[], each: (tick: number) => void = () => {}): number {
  s.step();
  each(1);
  for (let tick = 2; underWay(s, ships); tick++) {
    if (tick > SAIL_LIMIT) throw new Error('a ship never arrived');
    s.step();
    each(tick);
  }
  return s.tick;
}

/** The hull of `ship` where it is on its leg. */
function hullOf(s: Simulation, ship: Entity): HullPose {
  const at = anchorOf(s, ship);
  const drive = s.world.tryGet(ship, VehicleDrive);
  const from = drive?.from ?? at;
  const share = drive?.from == null ? 1 : drive.progress / 10_000;
  const bearing = drive?.helm?.bearing ?? s.world.get(ship, Vehicle).heading * 32;
  const along = (a: number, b: number): number => a + (b - a) * share;
  return hullPose(along(waterX(from), waterX(at)), along(waterY(from), waterY(at)), bearing);
}

function touching(s: Simulation, ships: readonly Entity[]): boolean {
  const hulls = ships.map((ship) => hullOf(s, ship));
  return hulls.some((a, i) => hulls.slice(i + 1).some((b) => hullsTouch(a, b)));
}

/** The points from `a` to `b` the shorter way round. */
function pointsBetween(a: number, b: number): number {
  const apart = Math.abs(a - b);
  return Math.min(apart, COMPASS_POINTS - apart);
}

describe('ship helm', () => {
  it('comes about on an arc: point by point, never faster than its hull swings, and under way', () => {
    const s = simOn(seaMap());
    const ship = crewedShip(s, node(30, 60));
    order(s, ship, node(90, 60));
    const TICKS_AT_FULL_WAY = 80;
    for (let i = 0; i < TICKS_AT_FULL_WAY; i++) s.step();
    expect(s.world.get(ship, VehicleDrive).helm?.way).toBe(SHIP_FULL_WAY);

    const goal = node(30, 62);
    order(s, ship, goal);
    let heading = s.world.get(ship, Vehicle).heading;
    let swungAt = 0;
    let firstSwing = 0;
    let lastSwing = 0;
    let slowest = SHIP_FULL_WAY;
    let widest = 0;
    sailOut(s, [ship], (tick) => {
      const now = s.world.get(ship, Vehicle).heading;
      const helm = s.world.tryGet(ship, VehicleDrive)?.helm;
      widest = Math.max(widest, Math.abs(anchorOf(s, ship).hy - 60));
      if (helm != null && pointsBetween(now, WEST) > 4) slowest = Math.min(slowest, helm.way);
      if (now === heading) return;
      expect(pointsBetween(now, heading)).toBe(1);
      if (swungAt > 0) expect(tick - swungAt).toBeGreaterThan(1);
      firstSwing ||= tick;
      if (pointsBetween(now, WEST) >= 4) lastSwing = tick;
      swungAt = tick;
      heading = now;
    });
    const HALF_TURN_LEAST_TICKS = 30;
    expect(lastSwing - firstSwing).toBeGreaterThan(HALF_TURN_LEAST_TICKS);
    expect(slowest).toBeGreaterThan(SHIP_FULL_WAY / 2);
    expect(widest).toBeGreaterThan(5);
    expect(anchorOf(s, ship)).toEqual(goal);
  });

  it('gathers way from rest and loses it onto its goal', () => {
    const s = simOn(seaMap());
    const ship = crewedShip(s, node(30, 60));
    order(s, ship, node(60, 60));
    const ways: number[] = [];
    sailOut(s, [ship], () => ways.push(s.world.tryGet(ship, VehicleDrive)?.helm?.way ?? 0));
    const SECOND = 12;
    expect(ways[SECOND]).toBeLessThan(SHIP_FULL_WAY / 2);
    expect(Math.max(...ways)).toBe(SHIP_FULL_WAY);
    const landfall = ways.filter((way) => way > 0).at(-1) ?? 0;
    expect(landfall).toBeLessThan(SHIP_FULL_WAY / 3);
  });

  it('holds one heading on a line between two of the lattice directions', () => {
    const s = simOn(seaMap());
    const ship = crewedShip(s, node(20, 40), 10);
    const goal = node(80, 60);
    order(s, ship, goal);
    let changes = 0;
    let heading = s.world.get(ship, Vehicle).heading;
    sailOut(s, [ship], () => {
      const now = s.world.get(ship, Vehicle).heading;
      if (now !== heading) changes++;
      heading = now;
    });
    expect(changes).toBeLessThanOrEqual(3);
    expect(anchorOf(s, ship)).toEqual(goal);
  });

  it('turns round on the spot, hardly moving, where the water has no room for an arc', () => {
    const s = simOn(seaMap((row) => Math.abs(row - 30) <= 1));
    const ship = crewedShip(s, node(60, 60));
    order(s, ship, node(30, 60));
    sailOut(s, [ship], () => {
      const helm = s.world.tryGet(ship, VehicleDrive)?.helm;
      if (helm != null && pointsBetween(s.world.get(ship, Vehicle).heading, WEST) > COMPASS_POINTS / 4) {
        expect(helm.way).toBeLessThan(SHIP_FULL_WAY / 3);
      }
    });
    expect(anchorOf(s, ship)).toEqual(node(30, 60));
  });

  it('moves its blocker cells on every node it enters while it holds its heading', () => {
    const s = simOn(seaMap());
    const ship = crewedShip(s, node(24, 24));
    order(s, ship, node(36, 24));
    sailOut(s, [ship], () => {
      expect(s.world.get(ship, Vehicle).heading).toBe(EAST); // the hull never swings
      expect(s.world.verifyCaches()).toEqual([]);
    });
    expect(anchorOf(s, ship)).toEqual(node(36, 24));
  });
});

describe('ships giving way', () => {
  const clearSail = (s: Simulation, ships: readonly Entity[]): number =>
    sailOut(s, ships, () => expect(touching(s, ships)).toBe(false));

  it('pass each other head on and crossing without touching', () => {
    const s = simOn(seaMap());
    const east = crewedShip(s, node(25, 60));
    const west = crewedShip(s, node(95, 60), WEST);
    const south = crewedShip(s, node(60, 15), SOUTH);
    order(s, east, node(90, 50));
    order(s, west, node(30, 70));
    order(s, south, node(60, 100));
    clearSail(s, [east, west, south]);
    expect(anchorOf(s, south)).toEqual(node(60, 100));
  });

  it('sail round a ship lying on their course', () => {
    const s = simOn(seaMap());
    const lying = crewedShip(s, node(55, 60), 0);
    const ship = crewedShip(s, node(25, 60));
    order(s, ship, node(90, 60));
    clearSail(s, [lying, ship]);
    expect(anchorOf(s, ship)).toEqual(node(90, 60));
  });

  it('come to lie hull by hull when a fleet is sent to one spot', () => {
    const s = simOn(seaMap());
    const spot = node(85, 60);
    const fleet = [35, 47, 59, 71].map((hy) => crewedShip(s, node(25, hy)));
    for (const ship of fleet) order(s, ship, spot);
    sailOut(s, fleet);
    expect(touching(s, fleet)).toBe(false);
    for (const ship of fleet) expect(hexDistance(anchorOf(s, ship), spot)).toBeLessThan(24);
  });

  it('look for a berth on their own side of the land', () => {
    const SPIT_ROW = 28;
    const SPIT_END = 50;
    const s = simOn(seaMap((row, col) => row !== SPIT_ROW || col >= SPIT_END));
    for (const hx of [41, 50, 59]) for (const hy of [60, 70]) crewedShip(s, node(hx, hy));
    const ship = crewedShip(s, node(50, 100));
    order(s, ship, node(50, 60));
    sailOut(s, [ship]);
    expect(anchorOf(s, ship).hy).toBeGreaterThan(2 * SPIT_ROW);
  });

  it('lie apart when both waited for their crews to take the same goal', () => {
    const s = simOn(seaMap());
    const spot = node(80, 60);
    const pair = [node(25, 50), node(25, 70)].map((at) => crewedShip(s, at));
    for (const ship of pair) {
      const live = s.world.mut(ship, Vehicle);
      live.passengers = live.passengers.map((seat) => (seat === null ? null : { ...seat, inside: false }));
      order(s, ship, spot);
    }
    sailOut(s, pair);
    const [first, second] = pair.map((ship) => anchorOf(s, ship));
    expect(first).toEqual(spot);
    expect(hexDistance(second ?? spot, spot)).toBeGreaterThan(HULL_GAP_NODES);
  });

  it('take the places of a group order though a ship that is leaving still lies there', () => {
    /** The goal snaps clear of the hull that still lies on it. */
    const HULL_NODES = 3;
    const s = simOn(seaMap());
    const [first, second] = [crewedShip(s, node(41, 60)), crewedShip(s, node(50, 60))];
    s.enqueue(
      playerCommand(P0, {
        kind: 'moveVehicleGroup',
        members: [
          { entity: first, x: 50, y: 60 },
          { entity: second, x: 59, y: 60 },
        ],
      }),
    );
    sailOut(s, [first, second]);
    expect(hexDistance(anchorOf(s, first), node(50, 60))).toBeLessThanOrEqual(HULL_NODES);
    expect(anchorOf(s, second)).toEqual(node(59, 60));
  });

  it('keep clear of a ship of their group order that cannot go where it is sent', () => {
    const s = simOn(seaMap((_row, col) => col < 34));
    const [first, second] = [crewedShip(s, node(41, 60)), crewedShip(s, node(50, 60))];
    s.enqueue(
      playerCommand(P0, {
        kind: 'moveVehicleGroup',
        members: [
          { entity: first, x: 50, y: 60 },
          { entity: second, x: 90, y: 60 },
        ],
      }),
    );
    sailOut(s, [first, second]);
    expect(anchorOf(s, second)).toEqual(node(50, 60));
    expect(touching(s, [first, second])).toBe(false);
  });

  it('moor apart when two are sent to one shore', () => {
    const s = simOn(seaMap());
    const shore = node(3, 60);
    const pair = [node(35, 50), node(35, 70)].map((at) => crewedShip(s, at, WEST));
    for (const ship of pair)
      s.enqueue(playerCommand(P0, { kind: 'dockVehicle', vehicle: ship, x: shore.hx, y: shore.hy }));
    sailOut(s, pair);
    for (const ship of pair) expect(s.world.get(ship, Vehicle).moored).toBe(true);
    expect(anchorOf(s, pair[0] as Entity)).not.toEqual(anchorOf(s, pair[1] as Entity));
  });

  it('sail through a strait a lying ship closes without searching the whole sea', () => {
    const s = simOn(seaMap((row, col) => (col !== 30 && col !== 31) || Math.abs(row - 30) <= 3));
    crewedShip(s, node(61, 60), 0);
    const ship = crewedShip(s, node(30, 60));
    order(s, ship, node(95, 60));
    sailOut(s, [ship]);
    expect(anchorOf(s, ship)).toEqual(node(95, 60));
  });

  it('sail on past the points of a round, though another ship is bound for the same one', () => {
    const ROUND = [node(40, 40), node(80, 40), node(80, 80), node(40, 80)];
    const ROUND_TICKS = 1000;
    const s = simOn(seaMap());
    const convoy = [node(30, 60), node(22, 72)].map((at) => crewedShip(s, at, 0));
    for (const ship of convoy)
      startVehicleRouteMarch(s.world, ship, ROUND, { atEnd: 'loop', peaceful: true });
    s.step();
    for (let tick = 0; tick < ROUND_TICKS; tick++) {
      s.step();
      for (const ship of convoy) expect(s.world.has(ship, VehicleDrive)).toBe(true);
    }
  });

  it('gather way again at once when sent away from the ship they slow for', () => {
    const s = simOn(seaMap());
    const ship = crewedShip(s, node(25, 60));
    const crossing = crewedShip(s, node(37, 76), 0);
    order(s, crossing, node(37, 20));
    s.run(12);
    order(s, ship, node(90, 60));
    s.step();
    const drive = () => s.world.get(ship, VehicleDrive);
    const way = (): number => drive().helm?.way ?? 0;
    // Into a leg with one more to go before the crossing ship.
    while (drive().from === null || drive().helm?.holdsAt !== drive().step + 1) s.step();
    const gathered = way();
    s.step();
    expect(way()).toBeLessThan(gathered);

    order(s, ship, node(25, 100));
    const before = way();
    s.step();
    expect(way()).toBeGreaterThan(before);
  });

  it('wait for the ship on a new course, though they have waited out their patience on the old one', () => {
    const s = simOn(seaMap((row) => Math.abs(row - 30) <= 1));
    const ship = crewedShip(s, node(44, 60));
    crewedShip(s, node(64, 60), 0);
    const astern = crewedShip(s, node(42, 60), 0);
    const waited = (): number => s.world.get(ship, VehicleDrive).helm?.waited ?? 0;
    order(s, ship, node(90, 60));
    s.step();
    while (waited() < SHIP_PATIENCE_TICKS) s.step();

    order(s, ship, node(24, 60));
    s.step();
    expect(waited()).toBe(0);
    while (waited() < SHIP_PATIENCE_TICKS) {
      s.step();
      expect(touching(s, [ship, astern])).toBe(false);
    }
  });

  it('push past one another in a strait too narrow for both, once their patience runs out', () => {
    const s = simOn(seaMap((row) => Math.abs(row - 30) <= 1));
    const east = crewedShip(s, node(25, 60));
    const west = crewedShip(s, node(95, 60), WEST);
    order(s, east, node(80, 60));
    order(s, west, node(40, 60));
    let longest = 0;
    sailOut(s, [east, west], () => {
      for (const ship of [east, west])
        longest = Math.max(longest, s.world.tryGet(ship, VehicleDrive)?.helm?.waited ?? 0);
    });
    expect(longest).toBeGreaterThan(0);
    expect(longest).toBeLessThanOrEqual(SHIP_PATIENCE_TICKS);
    expect(anchorOf(s, east).hx).toBeGreaterThan(anchorOf(s, west).hx);
    expect(s.world.has(east, VehicleRoute)).toBe(false);
  });
});
