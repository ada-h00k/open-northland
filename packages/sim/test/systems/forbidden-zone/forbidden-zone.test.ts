import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Building,
  Carrying,
  DEFAULT_WORK_FLAG_RADIUS,
  FORBIDDEN_ZONE_SHAPES,
  ForbiddenZone,
  type ForbiddenZoneShape,
  forbiddenZoneEntity,
  JobAssignment,
  LostWay,
  MoveGoal,
  Owner,
  PathRequest,
  PathRoute,
  PlayerOrder,
  Position,
  Resource,
  SiteAssignment,
  Stockpile,
  UnderConstruction,
} from '../../../src/components/index.js';
import { fx } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  cellAnchorNode,
  nodeOfPosition,
  playerCommand,
  positionOfNode,
  Simulation,
} from '../../../src/index.js';
import type { NodeId } from '../../../src/nav/terrain/index.js';
import { stampResourceFootprintData } from '../../../src/systems/footprint/index.js';
import { stampBrush } from '../../../src/systems/forbidden-zone/brush.js';
import { forbiddenZoneOf } from '../../../src/systems/forbidden-zone/index.js';
import { navigationLimitFor } from '../../../src/systems/signposts/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import { BUILDER, constructionContent, HEADQUARTERS, HOUSE } from '../economy/construction/system/support.js';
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
/** The carrier the fixture's headquarters employs, and a good it stores. */
const STORE_CARRIER = 24;
const STORED_GOOD = 1;
const OTHER_PLAYER = 1;
const NODES_PER_TILE = 2;
const WIDTH = 40;
const HEIGHT = 24;
const MID_ROW = 12;
/** The tile column the test zones stand on, between a walker at {@link WEST} and his goal at {@link EAST}. */
const ZONE_TILE = 20;
const WEST = 8;
const EAST = 32;
/** In tiles, as {@link paint} takes it. */
const ZONE_RADIUS = 3;
/** Enough ticks to cross the map and plan again. */
const CROSSING_TICKS = 1200;

function newSim(content = testContent()): Simulation {
  return new Simulation({ seed: 3, content, map: grassCellMap(WIDTH, HEIGHT) });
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
  sim.enqueue(
    playerCommand(player, {
      kind: 'paintForbiddenZone',
      player,
      stamps,
      radius: radius * NODES_PER_TILE,
      shape: 'circle',
      closed,
    }),
  );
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
  it('covers as far across as deep with either brush, the square its corners too', () => {
    const size = 31;
    const middle = 15;
    const radius = 9;
    const covered = (shape: ForbiddenZoneShape): Uint8Array => {
      const nodes = new Uint8Array(size * size);
      stampBrush(nodes, size, size, { x: middle, y: middle }, { radius, shape }, 1);
      return nodes;
    };
    for (const shape of FORBIDDEN_ZONE_SHAPES) {
      const nodes = covered(shape);
      const has = (x: number, y: number): boolean => nodes[y * size + x] === 1;
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        expect(has(middle + x * radius, middle + y * radius)).toBe(true);
        expect(has(middle + x * (radius + 1), middle + y * (radius + 1))).toBe(false);
      }
      expect(has(middle + radius - 1, middle + radius - 1)).toBe(shape === 'square');
    }
  });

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

  it('spreads a crowd it empties outside it, none of them stepping back or getting lost', () => {
    const sim = newSim();
    const crowd = Array.from({ length: 12 }, (_, i) =>
      person(sim, CARRIER, ZONE_TILE - 2 + (i % 4), MID_ROW - 1 + Math.floor(i / 4)),
    );
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    runTicks(sim, CROSSING_TICKS);
    let refused = 0;
    for (let t = 0; t < CROSSING_TICKS; t++) {
      sim.step();
      for (const e of crowd) if (sim.world.tryGet(e, PathRequest)?.failed === true) refused++;
    }
    expect(refused).toBe(0);
    expect(crowd.filter((e) => inZone(sim, e) || sim.world.has(e, LostWay))).toEqual([]);
  });

  /** A house site of the player's in the middle of the zone, or a finished headquarters. */
  function houseInZone(sim: Simulation, type: number, finished: boolean): Entity {
    const house = sim.world.create();
    const anchor = cellAnchorNode(ZONE_TILE, MID_ROW);
    sim.world.add(house, Position, positionOfNode(anchor.hx, anchor.hy));
    const built = fx.fromInt(finished ? 1 : 0);
    sim.world.add(house, Building, { ...standingHouse(sim.content, type, VIKING), built, level: 0 });
    if (!finished) sim.world.add(house, UnderConstruction, { labor: fx.fromInt(0) });
    sim.world.add(house, Stockpile, { amounts: new Map() });
    sim.world.add(house, Owner, { player: PLAYER });
    return house;
  }

  it.each([['pinned to it'], ['free to choose']])(
    'holds a builder %s off a site inside it and names the zone, not a lost way',
    (kind) => {
      const sim = newSim(constructionContent());
      const site = houseInZone(sim, HOUSE, false);
      const builder = person(sim, BUILDER, WEST, MID_ROW);
      if (kind === 'pinned to it') sim.world.add(builder, SiteAssignment, { site, pinned: true });
      paint(sim, [[ZONE_TILE, MID_ROW]], { radius: 8 });
      let seenLost = false;
      for (let t = 0; t < CROSSING_TICKS; t++) {
        sim.step();
        seenLost ||= sim.world.has(builder, LostWay);
      }
      expect(seenLost).toBe(false);
      expect(inZone(sim, builder)).toBe(false);
      expect(sim.workStatus(builder)).toEqual({ kind: 'forbiddenZone' });
    },
  );

  it('keeps a carrier with a load for his store inside it waiting, not lost', () => {
    const sim = newSim();
    const store = houseInZone(sim, HEADQUARTERS, true);
    const carrier = person(sim, STORE_CARRIER, WEST, MID_ROW);
    sim.world.add(carrier, JobAssignment, { workplace: store });
    sim.world.add(carrier, Carrying, { goodType: STORED_GOOD, amount: 1 });
    paint(sim, [[ZONE_TILE, MID_ROW]], { radius: 8 });
    let seenLost = false;
    for (let t = 0; t < CROSSING_TICKS; t++) {
      sim.step();
      seenLost ||= sim.world.has(carrier, LostWay);
    }
    expect(seenLost).toBe(false);
    expect(inZone(sim, carrier)).toBe(false);
    expect(sim.workStatus(carrier)).toEqual({ kind: 'forbiddenZone' });
  });

  /** A tree trunk nobody walks through on a node and the one east of it. */
  function trunkAt(sim: Simulation, hx: number, hy: number): void {
    const trunk = sim.world.create();
    sim.world.add(trunk, Position, positionOfNode(hx, hy));
    sim.world.add(trunk, Resource, { goodType: 1, remaining: 1, harvestAtomic: 24 });
    const walk = [
      { dx: 0, dy: 0 },
      { dx: 1, dy: 0 },
    ];
    stampResourceFootprintData(sim.world, trunk, { walk, build: [], work: [] });
  }

  it('leads a man out by the side of a wall he stands on when the nearest way out lies behind it', () => {
    const sim = newSim();
    const e = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    const wall = 2 * ZONE_TILE + 4;
    for (let y = 0; y < terrainOf(sim).height; y++) trunkAt(sim, wall, y);
    // A band from edge to edge of the map, ending just past the wall to the east and far off to the west.
    const band: [number, number][] = [];
    for (let row = 0; row < HEIGHT; row += 2) band.push([ZONE_TILE - 4, row]);
    paint(sim, band, { radius: 7 });
    expect(inZone(sim, e)).toBe(true);
    runTicks(sim, CROSSING_TICKS);
    expect(inZone(sim, e)).toBe(false);
    expect(nodeOfPosition(sim.world.get(e, Position).x, sim.world.get(e, Position).y).hx).toBeLessThan(wall);
  });

  it('calls no one lost over a way the zone closes together with a wall', () => {
    const sim = newSim();
    const e = person(sim, CARRIER, WEST, MID_ROW);
    const terrain = terrainOf(sim);
    paint(sim, [[ZONE_TILE, MID_ROW]], { radius: 2 });
    // Trunks close the column above and below the zone, which the zone's own labels do not read.
    for (let y = 0; y < terrain.height; y++) {
      if (forbiddenZoneOf(sim.world, terrain, PLAYER)?.closes(terrain.nodeAt(2 * ZONE_TILE, y)) !== true)
        trunkAt(sim, 2 * ZONE_TILE, y);
    }
    sim.world.add(e, MoveGoal, { cell: nodeAtTile(sim, EAST, MID_ROW) });
    let refused = false;
    for (let t = 0; t < 120; t++) {
      sim.step();
      refused ||= sim.world.tryGet(e, PathRequest)?.zoned === true;
    }
    expect(refused).toBe(true);
    expect(sim.world.has(e, LostWay)).toBe(false);
  });
});
