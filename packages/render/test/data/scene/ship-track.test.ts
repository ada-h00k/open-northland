import { components, halfCellMapFromCells, playerCommand, Simulation, systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { testContent } from '../../../../sim/test/fixtures/content.js';
import { tileToScreen } from '../../../src/data/projection/index.js';
import { collectSpriteScene } from '../../../src/data/scene/index.js';
import { roundedTrack } from '../../../src/data/scene/ship-track.js';

/** The curve a ship draws on: the lattice track rounded over the legs around it. */
describe('roundedTrack', () => {
  const screenAt = (track: readonly { hx: number; hy: number }[], at: number) => {
    const tile = roundedTrack(track, at);
    return tileToScreen(tile.x, tile.y);
  };
  const EAST_THEN_SOUTH = [
    ...Array.from({ length: 11 }, (_, i) => ({ hx: i, hy: 0 })),
    ...Array.from({ length: 10 }, (_, i) => ({ hx: 10, hy: 2 * (i + 1) })),
  ];
  const CORNER = 10;

  it('starts and ends on the ends of its track, and keeps a straight stretch', () => {
    const last = EAST_THEN_SOUTH.length - 1;
    expect(screenAt(EAST_THEN_SOUTH, 0)).toEqual(tileToScreen(0, 0));
    expect(screenAt(EAST_THEN_SOUTH, last)).toEqual(tileToScreen(5, 10));
    expect(screenAt(EAST_THEN_SOUTH, 5).y).toBeCloseTo(0);
  });

  it('cuts inside a corner', () => {
    const corner = tileToScreen(5, 0);
    const drawn = screenAt(EAST_THEN_SOUTH, CORNER);
    expect(drawn.x).toBeLessThan(corner.x);
    expect(drawn.y).toBeGreaterThan(corner.y);
  });

  it('moves a like distance along a like share of a leg, across every node', () => {
    const STEP = 0.25;
    for (let at = STEP; at < EAST_THEN_SOUTH.length - 1; at += STEP) {
      const from = screenAt(EAST_THEN_SOUTH, at - STEP);
      const to = screenAt(EAST_THEN_SOUTH, at);
      expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeLessThan(12);
    }
  });
});

describe('a ship under way over a real Simulation snapshot', () => {
  it('draws at an even pace across every node of a line between two lattice directions', () => {
    const MAP_CELLS = 60;
    const WATER = 1;
    const SHIP = 3;
    const CARRIER = 36;
    const FROM = { x: 20, y: 30 };
    const TO = { x: 80, y: 57 };
    const typeIds = new Array<number>(MAP_CELLS * MAP_CELLS).fill(WATER);
    const map = halfCellMapFromCells({ width: MAP_CELLS, height: MAP_CELLS, typeIds });
    const sim = new Simulation({ seed: 5, content: testContent(), map });
    sim.enqueueSetup({ kind: 'createVehicle', vehicleType: SHIP, ...FROM, tribe: 1, owner: 0 });
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: CARRIER,
      ...FROM,
      tribe: 1,
      owner: 0,
      vehicle: { ...FROM, inside: true },
    });
    sim.step();
    const [ship] = sim.world.query(components.Vehicle);
    const [commander] = sim.world.query(components.Settler);
    if (ship === undefined || commander === undefined) throw new Error('no crewed ship');
    components.seatPassenger(sim.world, ship, commander);
    systems.boardRider(sim.world, commander, ship);
    sim.enqueue(playerCommand(0, { kind: 'moveVehicle', vehicle: ship, ...TO }));
    sim.step();
    const drawn: { x: number; y: number }[] = [];
    for (let tick = 0; tick < 1000 && sim.world.has(ship, components.VehicleDrive); tick++) {
      sim.step();
      const item = collectSpriteScene(sim.snapshot()).items.find((drawnItem) => drawnItem.ref === ship);
      if (item === undefined) throw new Error('the ship is not drawn');
      drawn.push({ x: item.x, y: item.y });
    }
    const paces = drawn.slice(1).map((to, i) => {
      const from = drawn[i] ?? to;
      return { x: to.x - from.x, y: to.y - from.y };
    });
    expect(paces.length).toBeGreaterThan(100);
    const MOST_CHANGE_PX = 1;
    for (const [i, pace] of paces.entries()) {
      const last = paces[i - 1] ?? pace;
      expect(Math.hypot(pace.x - last.x, pace.y - last.y)).toBeLessThan(MOST_CHANGE_PX);
    }
  });
});
