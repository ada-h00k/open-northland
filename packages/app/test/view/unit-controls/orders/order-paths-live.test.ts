import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { VEHICLE_CATAPULT } from '@open-northland/content/catalog/ids/index';
import { halfCellToScreen } from '@open-northland/render';
import { type Entity, type PlayerCommand, playerCommand, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerDirect, spawnVehicleDirect } from '@open-northland/world/game/sandbox/index';
import { nodeBounds } from '@open-northland/world-view/picking';
import { describe, expect, it } from 'vitest';
import { createSceneSim } from '../../../../src/scenes/runtime.js';
import { sendAboard } from '../../../../src/scenes/vehicles/fleet.js';
import { createOrderPaths } from '../../../../src/view/unit-controls/orders/order-paths.js';

/** The paths read off a running simulation's own snapshots, which carry only a part of each component. */

const MAP = { width: 40, height: 30 };
/** Ticks for a commander to board and a drive to get under way. */
const SET_OUT_TICKS = 200;
const DRIVE_BUDGET = 3000;
/** World px a line may end from the ordered node: a vehicle stops where its hull fits. */
const NEAR = 120;

function harness() {
  const sim: Simulation = createSceneSim({
    seed: 5,
    terrain: grassTerrain(MAP.width, MAP.height),
    build: () => {},
  });
  const paths = createOrderPaths({ content: sim.content, nodeWidth: nodeBounds(MAP).width });
  return {
    sim,
    order: (command: PlayerCommand) => sim.enqueue(playerCommand(HUMAN_PLAYER, command)),
    run: (ticks: number) => {
      for (let i = 0; i < ticks; i++) sim.step();
    },
    pathsOf: (...units: Entity[]) => paths(sim.snapshot(), new Set<number>(units), HUMAN_PLAYER),
  };
}

const crewed = (sim: Simulation, y: number): Entity => {
  const vehicle = spawnVehicleDirect(sim, VEHICLE_CATAPULT, 4, y);
  sendAboard(sim, vehicle, ARMED.shortSword, { x: 2, y });
  return vehicle;
};
const near = (stop: { x: number; y: number } | undefined, hx: number, hy: number): boolean => {
  const spot = halfCellToScreen(hx, hy);
  return stop !== undefined && Math.hypot(stop.x - spot.x, stop.y - spot.y) < NEAR;
};

describe('createOrderPaths on a running simulation', () => {
  it("draws a vehicle's drive under way and keeps the last one until it arrives", () => {
    const { sim, order, run, pathsOf } = harness();
    const vehicle = crewed(sim, 5);
    run(SET_OUT_TICKS);
    order({ kind: 'moveVehicle', vehicle, x: 40, y: 10 });
    order({ kind: 'moveVehicle', vehicle, x: 40, y: 44, queued: true });
    run(5);
    const [path] = pathsOf(vehicle);
    expect(path?.stops).toHaveLength(2);
    expect(near(path?.stops[0], 40, 10)).toBe(true);
    expect(near(path?.stops[1], 40, 44)).toBe(true);

    let ticks = 0;
    while (pathsOf(vehicle)[0]?.stops.length === 2 && ticks++ < DRIVE_BUDGET) run(1);
    const last = pathsOf(vehicle)[0]?.stops ?? [];
    expect(last).toHaveLength(1);
    expect(near(last[0], 40, 44)).toBe(true);
    while (pathsOf(vehicle).length > 0 && ticks++ < DRIVE_BUDGET) run(1);
    expect(pathsOf(vehicle)).toEqual([]);
    expect(ticks).toBeLessThan(DRIVE_BUDGET);
  });

  it('draws one path for vehicles sent together', () => {
    const { sim, order, run, pathsOf } = harness();
    const pair = [5, 10].map((y) => crewed(sim, y));
    run(SET_OUT_TICKS);
    const [first, second] = pair;
    if (first === undefined || second === undefined) throw new Error('two catapults');
    const send = (x: number, y: number, queued: boolean): void =>
      order({
        kind: 'moveVehicleGroup',
        members: [
          { entity: first, x, y },
          { entity: second, x: x + 4, y },
        ],
        queued,
      });
    send(40, 20, false);
    send(60, 40, true);
    run(5);
    expect(pathsOf(first, second).map((path) => path.stops.length)).toEqual([2]);
  });

  it('keeps the line of a settler walking to board as the last of its orders', () => {
    const { sim, order, run, pathsOf } = harness();
    const vehicle = spawnVehicleDirect(sim, VEHICLE_CATAPULT, 30, 5);
    const entity = spawnSettlerDirect(sim, ARMED.shortSword, 4, 5);
    order({ kind: 'moveUnit', entity, x: 14, y: 10 });
    order({ kind: 'attachToVehicle', entity, vehicle, queued: true });
    run(2);
    const kinds = () => pathsOf(entity).flatMap((path) => path.stops.map((stop) => stop.kind));
    expect(kinds()).toEqual(['move', 'task']);
    let ticks = 0;
    while (kinds().length === 2 && ticks++ < DRIVE_BUDGET) run(1);
    run(5);
    expect(kinds()).toEqual(['task']);
  });

  it('draws the round of two soldiers on patrol as one, lap after lap, until another order', () => {
    const { sim, order, run, pathsOf } = harness();
    const [first, second] = [4, 6].map((y) => spawnSettlerDirect(sim, ARMED.shortSword, 4, y));
    if (first === undefined || second === undefined) throw new Error('two soldiers');
    const patrol = (x: number, y: number, queued: boolean): void =>
      order({
        kind: 'attackMoveUnitGroup',
        members: [
          { entity: first, x, y },
          { entity: second, x, y: y + 2 },
        ],
        patrol: true,
        queued,
      });
    patrol(24, 8, false);
    run(2);
    const [round] = pathsOf(first, second);
    expect(round).toMatchObject({ round: 'line', stops: [{ kind: 'patrol' }, { kind: 'patrol' }] });
    expect(near(round?.stops[1], 24, 9)).toBe(true);

    patrol(24, 30, true);
    run(2);
    const paths = pathsOf(first, second);
    expect(paths.map((path) => [path.round, path.stops.length])).toEqual([['circle', 3]]);
    expect(near(paths[0]?.stops[2], 24, 31)).toBe(true);
    for (let lap = 0; lap < 10; lap++) {
      run(SET_OUT_TICKS);
      expect(pathsOf(first, second).map((path) => path.stops)).toEqual([paths[0]?.stops]);
    }

    order({ kind: 'moveUnit', entity: first, x: 40, y: 10 });
    run(2);
    expect(pathsOf(first)).toEqual([]);
  });

  it('turns a patrol queued behind a walk into its round once it starts', () => {
    const { sim, order, run, pathsOf } = harness();
    const entity = spawnSettlerDirect(sim, ARMED.shortSword, 4, 5);
    order({ kind: 'moveUnit', entity, x: 20, y: 10 });
    order({ kind: 'attackMoveUnit', entity, x: 40, y: 10, patrol: true, queued: true });
    order({ kind: 'attackMoveUnit', entity, x: 40, y: 30, patrol: true, queued: true });
    run(2);
    const shown = () => pathsOf(entity).map(({ round, stops }) => [round, ...stops.map(({ kind }) => kind)]);
    expect(shown()).toEqual([[undefined, 'move', 'patrol', 'patrol']]);
    let ticks = 0;
    while (shown()[0]?.[0] === undefined && ticks++ < DRIVE_BUDGET) run(1);
    run(5);
    expect(shown()).toEqual([['circle', 'patrol', 'patrol', 'patrol']]);
  });

  it("draws a catapult's patrol, and the leg under way once a drive waits behind it", () => {
    const { sim, order, run, pathsOf } = harness();
    const vehicle = crewed(sim, 5);
    run(SET_OUT_TICKS);
    order({ kind: 'moveVehicle', vehicle, x: 40, y: 10, attackMove: true, patrol: true });
    run(5);
    const [round] = pathsOf(vehicle);
    expect(round).toMatchObject({ round: 'line', stops: [{ kind: 'patrol' }, { kind: 'patrol' }] });
    expect(near(round?.stops[1], 40, 10)).toBe(true);
    order({ kind: 'moveVehicle', vehicle, x: 40, y: 44, queued: true });
    run(5);
    expect(pathsOf(vehicle)).toMatchObject([
      { round: undefined, stops: [{ kind: 'attack' }, { kind: 'move' }] },
    ]);
  });
});
