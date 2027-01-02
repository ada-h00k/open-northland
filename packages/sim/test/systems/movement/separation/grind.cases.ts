import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Engagement,
  MoveGoal,
  Obstructed,
  PathFollow,
  PathRequest,
  PathRoute,
  PlayerOrder,
  Position,
  WalkFacing,
} from '../../../../src/components/index.js';
import { fx } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { halfCellMapFromCells, nodeOfPosition, positionOfNode, Simulation } from '../../../../src/index.js';
import type { TerrainGraph } from '../../../../src/nav/terrain/index.js';
import { pathfindingSystem } from '../../../../src/systems/index.js';
import {
  OBSTRUCTED_MAX_REROUTES,
  OBSTRUCTED_REROUTE_TICKS,
  updateObstruction,
} from '../../../../src/systems/movement/collision/separation/obstruction.js';
import { separationSystem } from '../../../../src/systems/movement/collision/separation.js';
import { placing } from '../../../fixtures/buildings.js';
import { testContent } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';
import { HUT, HUT_FOOTPRINT, placementContent } from '../../footprint/building-placement/support.js';
import {
  GRASS,
  grassMap,
  nodeOf,
  orderTo,
  P0,
  P1,
  SOLDIER,
  settlerAt,
  sim,
  VIKING,
  WATER,
  walkStraightTo,
  wallAt,
} from './support.js';

const NOT_GHOST = false;
const FIRM_NEAR = true;
/** Past the tick a walker held where it stands gives its walk up. */
const GIVE_UP_TICKS = OBSTRUCTED_REROUTE_TICKS * (OBSTRUCTED_MAX_REROUTES + 2);
/** Time enough to walk a node. */
const SETTLE_TICKS = 20;

/** One grind-window update for a firm `runner` held among firm bodies, as the separation pass runs it. */
function grindPass(s: Simulation, terrain: TerrainGraph, runner: Entity): void {
  const legCost = s.world.tryGet(runner, PathFollow)?.legCost ?? 0;
  updateObstruction(s.world, ctxOf(s), terrain, runner, legCost, NOT_GHOST, FIRM_NEAR);
}

/** A grind driven by hand: the crowd holds `runner` where it stands, facing its leg, the grind window runs
 *  after each pass and the pathfinder serves what it asks. Returns the ticks it asked on and the tick it
 *  gave its goal up. */
function wedge(s: Simulation, runner: Entity, ticks: number): { asks: number[]; stoodDown: number | null } {
  const terrain = s.terrain;
  if (terrain === undefined) throw new Error('mapped sim expected');
  const held = { ...s.world.get(runner, Position) };
  const goal = s.world.get(runner, MoveGoal).cell;
  const asks: number[] = [];
  for (let tick = 1; tick <= ticks; tick++) {
    const at = s.world.mut(runner, Position);
    at.x = held.x;
    at.y = held.y;
    const facing = s.world.mut(runner, WalkFacing);
    facing.direction = facing.target;
    grindPass(s, terrain, runner);
    if (s.world.tryGet(runner, MoveGoal)?.cell !== goal) return { asks, stoodDown: tick };
    if (s.world.tryGet(runner, PathRequest)?.grind === true) asks.push(tick);
    pathfindingSystem(s.world, ctxOf(s));
  }
  return { asks, stoodDown: null };
}

/** A water map with a grass corridor `rows` cells high along its middle. */
function corridorSim(widthCells: number, rows: number): Simulation {
  const heightCells = rows + 2;
  const typeIds = new Array<number>(widthCells * heightCells).fill(WATER);
  for (let row = 1; row <= rows; row++) typeIds.fill(GRASS, row * widthCells, (row + 1) * widthCells);
  return new Simulation({
    seed: 1,
    content: testContent(),
    map: halfCellMapFromCells({ width: widthCells, height: heightCells, typeIds }),
  });
}

describe('unit body collision - grind reroutes', () => {
  it('a wedged fighter keeps its route and waits before asking for the same one again', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();

    const { asks, stoodDown } = wedge(s, runner, GIVE_UP_TICKS);

    // Four windows, the first two answered alike: the second ask waits one window, the third would wait
    // three and the stand-down comes first, on the tick it always did.
    expect(asks).toEqual([OBSTRUCTED_REROUTE_TICKS, 3 * OBSTRUCTED_REROUTE_TICKS]);
    expect(stoodDown).toBe(OBSTRUCTED_REROUTE_TICKS * (OBSTRUCTED_MAX_REROUTES + 1));
    expect(s.world.has(runner, PathFollow)).toBe(false);
    expect(s.world.has(runner, Obstructed)).toBe(false);
  });

  it('a walker that gives its walk up on a free node stays there', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();
    const held = { ...s.world.get(runner, Position) };
    expect(held).toEqual(positionOfNode(4, 6));

    wedge(s, runner, GIVE_UP_TICKS);

    expect(s.world.has(runner, MoveGoal)).toBe(false);
    s.run(SETTLE_TICKS);
    expect(s.world.get(runner, Position)).toEqual(held);
  });

  it('a walker that gives its walk up between two nodes settles on the centre of the nearer, if free', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    while (s.world.get(runner, Position).x === positionOfNode(4, 6).x) s.step();
    expect(nodeOf(s, runner)).toEqual({ x: 4, y: 6 });

    wedge(s, runner, GIVE_UP_TICKS);

    expect(s.world.get(runner, MoveGoal).cell).toBe(s.terrain?.nodeAt(4, 6));
    s.run(SETTLE_TICKS);
    expect(s.world.get(runner, Position)).toEqual(positionOfNode(4, 6));
    expect(s.world.has(runner, MoveGoal)).toBe(false);
  });

  it('a walker the crowd still holds short of the free node it settles on walks nowhere else', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    while (s.world.get(runner, Position).x === positionOfNode(4, 6).x) s.step();
    wedge(s, runner, GIVE_UP_TICKS);
    expect(s.world.get(runner, MoveGoal).cell).toBe(s.terrain?.nodeAt(4, 6));

    wedge(s, runner, GIVE_UP_TICKS);

    expect(s.world.has(runner, MoveGoal)).toBe(false);
  });

  it('a walker that gives its walk up in a doorway rests beside it', () => {
    const s = new Simulation({ seed: 1, content: placementContent(), map: grassMap(12, 6) });
    const house = { x: 5, y: 6 };
    s.enqueueSetup({ kind: 'placeBuilding', ...placing(s.content, HUT, VIKING), ...house });
    s.step();
    const door = { x: house.x + HUT_FOOTPRINT.door.dx, y: house.y + HUT_FOOTPRINT.door.dy };
    const runner = settlerAt(s, door.x, door.y, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();
    expect(nodeOf(s, runner)).toEqual(door);

    wedge(s, runner, GIVE_UP_TICKS);

    const rest = s.terrain?.coordsOf(s.world.get(runner, MoveGoal).cell);
    expect(hexDistanceBetween(door.x, door.y, rest?.x ?? 0, rest?.y ?? 0)).toBe(1);
  });

  it('a walker that gives its walk up rests on the free node nearest it, not beside a body', () => {
    const s = sim();
    const terrain = s.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();
    const at = s.world.get(runner, Position);
    const here = nodeOfPosition(at.x, at.y);
    const other = settlerAt(s, 4, 6, SOLDIER, P0);

    wedge(s, runner, GIVE_UP_TICKS);

    const rest = terrain.coordsOf(s.world.get(runner, MoveGoal).cell);
    expect(hexDistanceBetween(here.hx, here.hy, rest.x, rest.y)).toBe(1);
    expect(s.world.get(other, Position)).toEqual(positionOfNode(here.hx, here.hy));
  });

  it('gives up the walk of a marching man in the pass that still weighs him against a mate', () => {
    const s = sim();
    const [marching, engaged] = [settlerAt(s, 4, 6, SOLDIER, P0), settlerAt(s, 4, 6, SOLDIER, P0)];
    for (const e of [marching, engaged]) walkStraightTo(s, e, 16, 6);
    s.world.add(marching, PlayerOrder, {});
    s.world.add(engaged, Engagement, { repathAt: 0 });
    s.world.add(marching, Obstructed, {
      ticks: OBSTRUCTED_REROUTE_TICKS - 1,
      reroutes: OBSTRUCTED_MAX_REROUTES,
      hold: 0,
      ...s.world.get(marching, Position),
    });

    separationSystem(s.world, ctxOf(s));

    expect(s.world.has(marching, PathFollow)).toBe(false);
    expect(s.world.has(engaged, PathFollow)).toBe(true);
  });

  it('keeps a column-step route while wedged past the skipped row', () => {
    const s = sim();
    const terrain = s.terrain;
    if (terrain === undefined) throw new Error('mapped sim expected');
    const runner = settlerAt(s, 4, 1, SOLDIER, P0);
    orderTo(s, runner, 4, 11);
    s.step();
    const route = s.world.get(runner, PathRoute).nodes;
    const first = route[1];
    if (first === undefined) throw new Error('expected a route');
    expect([terrain.xOf(first), terrain.yOf(first)]).toEqual([4, 3]);
    // Into the step's second half, where the rows bracketing the walker hold the skipped row 2.
    const skipped = fx.fromInt(1);
    for (let tick = 0; tick < 40 && s.world.get(runner, Position).y <= skipped; tick++) s.step();
    expect(s.world.get(runner, PathFollow).index).toBe(1);

    wedge(s, runner, OBSTRUCTED_REROUTE_TICKS * OBSTRUCTED_MAX_REROUTES);

    expect(s.world.get(runner, PathRoute).nodes).toBe(route);
    expect(s.world.get(runner, Obstructed).hold).toBeGreaterThan(0);
  });

  it('takes a different route at once, with no wait', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();
    const route = s.world.get(runner, PathRoute).nodes;
    // A post standing on the route ahead from the first window on: the reroute finds a flank.
    const blocked = s.terrain?.nodeAt(14, 6);
    expect(route.some((stop) => stop === blocked)).toBe(true);
    settlerAt(s, 14, 6, SOLDIER, P1);

    const { asks } = wedge(s, runner, OBSTRUCTED_REROUTE_TICKS);

    expect(asks).toEqual([OBSTRUCTED_REROUTE_TICKS]);
    const taken = s.world.get(runner, PathRoute).nodes;
    expect(taken).not.toBe(route);
    expect(taken.some((stop) => stop === blocked)).toBe(false);
    expect(s.world.get(runner, Obstructed).hold).toBe(0);
  });

  it('drops the route and fails the request when no route is left', () => {
    const s = sim();
    const runner = settlerAt(s, 4, 6, SOLDIER, P0);
    orderTo(s, runner, 16, 6);
    s.step();
    wallAt(s, 10, P1); // a standing line seals the far side from the first window on

    const { asks } = wedge(s, runner, OBSTRUCTED_REROUTE_TICKS);

    expect(asks).toEqual([OBSTRUCTED_REROUTE_TICKS]);
    expect(s.world.has(runner, PathFollow)).toBe(false);
    expect(s.world.get(runner, PathRequest).failed).toBe(true);
  });

  it('two groups crossing a corridor all arrive no later than before', () => {
    /** The tick the last walker arrived when every grind reroute dropped its route and asked again. */
    const ARRIVED_BY = 147;
    const s = corridorSim(16, 2);
    const rows = [2, 3, 4, 5];
    const walkers = new Map<Entity, { x: number; y: number }>();
    for (const y of rows) {
      const east = settlerAt(s, 8, y, SOLDIER, P0);
      orderTo(s, east, 26, y);
      walkers.set(east, { x: 26, y });
      const west = settlerAt(s, 23, y, SOLDIER, P0);
      orderTo(s, west, 5, y);
      walkers.set(west, { x: 5, y });
    }
    s.run(ARRIVED_BY);

    for (const [e, goal] of walkers) {
      expect(nodeOf(s, e)).toEqual(goal);
      expect(s.world.has(e, MoveGoal)).toBe(false);
    }
  });
});
