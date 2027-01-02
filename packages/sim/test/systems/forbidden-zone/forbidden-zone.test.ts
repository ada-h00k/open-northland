import { describe, expect, it } from 'vitest';
import {
  addPerson,
  DEFAULT_WORK_FLAG_RADIUS,
  ForbiddenZone,
  forbiddenZoneEntity,
  LostWay,
  MoveGoal,
  Owner,
  PathRoute,
  PlayerOrder,
  Position,
} from '../../../src/components/index.js';
import { fx } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import { cellAnchorNode, nodeOfPosition, playerCommand, Simulation } from '../../../src/index.js';
import type { NodeId } from '../../../src/nav/terrain/index.js';
import { forbiddenZoneOf } from '../../../src/systems/forbidden-zone/index.js';
import { navigationLimitFor } from '../../../src/systems/signposts/index.js';
import { testContent } from '../../fixtures/content.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import {
  bindToFlag,
  makeWoodcutter,
  placeFellableTree,
  runTicks,
  VIKING,
} from '../settlers/drives/gatherer-flag/support.js';

const PLAYER = 0;
/** A trade with no work on an empty map. */
const CARRIER = 36;
const OTHER_PLAYER = 1;
const WIDTH = 40;
const HEIGHT = 24;
const MID_ROW = 12;
/** The tile column the test zones stand on, between a walker at {@link WEST} and his goal at {@link EAST}. */
const ZONE_TILE = 20;
const WEST = 8;
const EAST = 32;
const ZONE_RADIUS = 3;
/** Enough ticks to cross the map and plan again. */
const CROSSING_TICKS = 1200;

function newSim(): Simulation {
  return new Simulation({ seed: 3, content: testContent(), map: grassCellMap(WIDTH, HEIGHT) });
}

function terrainOf(sim: Simulation) {
  if (sim.terrain === undefined) throw new Error('the zone tests need a map');
  return sim.terrain;
}

function nodeAtTile(sim: Simulation, x: number, y: number): NodeId {
  const anchor = cellAnchorNode(x, y);
  return terrainOf(sim).nodeAt(anchor.hx, anchor.hy);
}

function paint(
  sim: Simulation,
  tiles: readonly (readonly [number, number])[],
  { radius = ZONE_RADIUS, closed = true, player = PLAYER } = {},
): void {
  const stamps = tiles.map(([x, y]) => {
    const anchor = cellAnchorNode(x, y);
    return { x: anchor.hx, y: anchor.hy };
  });
  sim.enqueue(playerCommand(player, { kind: 'paintForbiddenZone', player, stamps, radius, closed }));
  sim.step();
}

/** The whole map column, top to bottom. */
function wall(x: number): [number, number][] {
  return Array.from({ length: HEIGHT }, (_, y) => [x, y]);
}

function person(sim: Simulation, jobType: number, x: number, y: number): Entity {
  const e = sim.world.create();
  const anchor = cellAnchorNode(x, y);
  sim.world.add(e, Position, { x: fx.div(fx.fromInt(anchor.hx), fx.fromInt(2)), y: fx.fromInt(y) });
  const none = fx.fromInt(0);
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType,
    hunger: none,
    fatigue: none,
    piety: none,
    enjoyment: none,
  });
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

function soldierJob(sim: Simulation): number {
  const job = sim.content.jobs.find((j) => j.id.startsWith('soldier'));
  if (job === undefined) throw new Error('the fixture has no soldier');
  return job.typeId;
}

function standingNode(sim: Simulation, e: Entity): NodeId {
  const p = sim.world.get(e, Position);
  const n = nodeOfPosition(p.x, p.y);
  return terrainOf(sim).nodeAt(n.hx, n.hy);
}

function inZone(sim: Simulation, e: Entity): boolean {
  return forbiddenZoneOf(sim.world, terrainOf(sim), PLAYER)?.closes(standingNode(sim, e)) === true;
}

describe('forbidden zone', () => {
  it('keeps painted cells once, opens what is erased and leaves nothing behind', () => {
    const sim = newSim();
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    const carrier = forbiddenZoneEntity(sim.world, PLAYER);
    if (carrier === null) throw new Error('nothing was painted');
    const { runs } = sim.world.get(carrier, ForbiddenZone);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    expect(sim.world.get(carrier, ForbiddenZone).runs).toBe(runs);
    expect(forbiddenZoneEntity(sim.world, OTHER_PLAYER)).toBeNull();
    paint(sim, [[ZONE_TILE, MID_ROW]], { closed: false });
    expect(forbiddenZoneEntity(sim.world, PLAYER)).toBeNull();
  });

  it('stops a gatherer working a tree the zone closes, and frees him once it is erased', () => {
    const sim = newSim();
    const gatherer = makeWoodcutter(sim, WEST, MID_ROW);
    sim.world.add(gatherer, Owner, { player: PLAYER });
    bindToFlag(sim, gatherer, WEST, MID_ROW, DEFAULT_WORK_FLAG_RADIUS);
    const tree = placeFellableTree(sim, WEST + 5, MID_ROW);
    paint(sim, [[WEST + 5, MID_ROW]], { radius: 2 });
    expect(runTicks(sim, CROSSING_TICKS)).toEqual([]);
    expect(sim.world.isAlive(tree)).toBe(true);
    expect(inZone(sim, gatherer)).toBe(false);
    paint(sim, [[WEST + 5, MID_ROW]], { radius: 2, closed: false });
    runTicks(sim, CROSSING_TICKS);
    expect(sim.world.isAlive(tree)).toBe(false);
  });

  it('leads his own walk round the zone and an ordered one straight through', () => {
    const sim = newSim();
    const own = person(sim, CARRIER, WEST, MID_ROW);
    const ordered = person(sim, CARRIER, WEST, MID_ROW + 1);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    sim.world.add(own, MoveGoal, { cell: nodeAtTile(sim, EAST, MID_ROW) });
    const to = cellAnchorNode(EAST, MID_ROW + 1);
    sim.enqueue(playerCommand(PLAYER, { kind: 'moveUnit', entity: ordered, x: to.hx, y: to.hy }));
    runTicks(sim, 2);
    const zone = forbiddenZoneOf(sim.world, terrainOf(sim), PLAYER);
    const stopsInside = (e: Entity): number =>
      sim.world.get(e, PathRoute).nodes.filter((node) => zone?.closes(node) === true).length;
    expect(stopsInside(own)).toBe(0);
    expect(stopsInside(ordered)).toBeGreaterThan(0);
  });

  it('reaches nothing behind a zone that closes every way round', () => {
    const sim = newSim();
    const e = person(sim, CARRIER, WEST, MID_ROW);
    paint(sim, wall(ZONE_TILE), { radius: 1 });
    const limit = navigationLimitFor(sim.world, sim.content, terrainOf(sim), e);
    expect(limit?.allowsNode(nodeAtTile(sim, WEST + 4, MID_ROW))).toBe(true);
    expect(limit?.allowsNode(nodeAtTile(sim, EAST, MID_ROW))).toBe(false);
  });

  it('turns a walker round whose goal the stroke closes', () => {
    const sim = newSim();
    const e = person(sim, CARRIER, WEST, MID_ROW);
    sim.world.add(e, MoveGoal, { cell: nodeAtTile(sim, ZONE_TILE, MID_ROW) });
    runTicks(sim, 10);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    runTicks(sim, CROSSING_TICKS);
    expect(inZone(sim, e)).toBe(false);
  });

  it('leads out whoever it is painted over, a worker by his flag among them, but not a soldier', () => {
    const sim = newSim();
    const civilian = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    const soldier = person(sim, soldierJob(sim), ZONE_TILE + 1, MID_ROW);
    const gatherer = makeWoodcutter(sim, ZONE_TILE - 1, MID_ROW);
    sim.world.add(gatherer, Owner, { player: PLAYER });
    bindToFlag(sim, gatherer, ZONE_TILE - 1, MID_ROW, DEFAULT_WORK_FLAG_RADIUS);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    expect(runTicks(sim, CROSSING_TICKS)).toEqual([]);
    expect(inZone(sim, civilian)).toBe(false);
    expect(inZone(sim, gatherer)).toBe(false);
    expect(sim.world.has(gatherer, LostWay)).toBe(false);
    expect(sim.workStatus(gatherer)).toEqual({ kind: 'forbiddenZone' });
    expect(inZone(sim, soldier)).toBe(true);
  });

  it('takes an ordered man into the zone and lets him walk out on his own after', () => {
    const sim = newSim();
    const e = person(sim, CARRIER, WEST, MID_ROW);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    const to = cellAnchorNode(ZONE_TILE, MID_ROW);
    sim.enqueue(playerCommand(PLAYER, { kind: 'moveUnit', entity: e, x: to.hx, y: to.hy }));
    let entered = false;
    for (let t = 0; t < CROSSING_TICKS && !entered; t++) {
      sim.step();
      entered = standingNode(sim, e) === nodeAtTile(sim, ZONE_TILE, MID_ROW);
    }
    expect(entered).toBe(true);
    runTicks(sim, CROSSING_TICKS);
    expect(sim.world.has(e, PlayerOrder)).toBe(false);
    expect(inZone(sim, e)).toBe(false);
  });
});
