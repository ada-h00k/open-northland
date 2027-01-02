import {
  addPerson,
  Building,
  Owner,
  Position,
  Resource,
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
import { forbiddenZoneOf } from '../../../src/systems/forbidden-zone/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { grassCellMap } from '../../fixtures/terrain.js';
import { VIKING } from '../settlers/drives/gatherer-flag/support.js';

export const PLAYER = 0;
/** A trade with no work on an empty map. */
export const CARRIER = 36;
export const NODES_PER_TILE = 2;
export const WIDTH = 40;
export const HEIGHT = 24;
export const MID_ROW = 12;
/** The tile column the test zones stand on, between a walker at {@link WEST} and his goal at {@link EAST}. */
export const ZONE_TILE = 20;
export const WEST = 8;
export const EAST = 32;
/** In tiles, as {@link paint} takes it. */
export const ZONE_RADIUS = 3;
/** Enough ticks to cross the map and plan again. */
export const CROSSING_TICKS = 1200;

export function newSim(content = testContent()): Simulation {
  return new Simulation({ seed: 3, content, map: grassCellMap(WIDTH, HEIGHT) });
}

export function terrainOf(sim: Simulation) {
  if (sim.terrain === undefined) throw new Error('the zone tests need a map');
  return sim.terrain;
}

export function nodeAtTile(sim: Simulation, x: number, y: number): NodeId {
  const anchor = cellAnchorNode(x, y);
  return terrainOf(sim).nodeAt(anchor.hx, anchor.hy);
}

/** One stroke of the brush over `tiles`, and the tick that applies it. */
export function paint(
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
export function wall(x: number): [number, number][] {
  return Array.from({ length: HEIGHT }, (_, y) => [x, y]);
}

export function person(sim: Simulation, jobType: number, x: number, y: number): Entity {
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

export function soldierJob(sim: Simulation): number {
  const job = sim.content.jobs.find((j) => j.id.startsWith('soldier'));
  if (job === undefined) throw new Error('the fixture has no soldier');
  return job.typeId;
}

export function standingNode(sim: Simulation, e: Entity): NodeId {
  const p = sim.world.get(e, Position);
  const n = nodeOfPosition(p.x, p.y);
  return terrainOf(sim).nodeAt(n.hx, n.hy);
}

export function inZone(sim: Simulation, e: Entity): boolean {
  return (
    forbiddenZoneOf(sim.world, sim.content, terrainOf(sim), PLAYER)?.closes(standingNode(sim, e)) === true
  );
}

/** A house site of the player's in the middle of the zone, or a finished headquarters. */
export function houseInZone(sim: Simulation, type: number, finished: boolean): Entity {
  return houseAt(sim, type, ZONE_TILE, MID_ROW, { finished });
}

/** A finished house of the player's on a tile with `stock` on its shelves, or its building site. */
export function houseAt(
  sim: Simulation,
  type: number,
  x: number,
  y: number,
  { finished = true, stock = [] }: { finished?: boolean; stock?: readonly [number, number][] } = {},
): Entity {
  const house = sim.world.create();
  const anchor = cellAnchorNode(x, y);
  sim.world.add(house, Position, positionOfNode(anchor.hx, anchor.hy));
  const built = fx.fromInt(finished ? 1 : 0);
  sim.world.add(house, Building, { ...standingHouse(sim.content, type, VIKING), built, level: 0 });
  if (!finished) sim.world.add(house, UnderConstruction, { labor: fx.fromInt(0) });
  sim.world.add(house, Stockpile, { amounts: new Map(stock) });
  sim.world.add(house, Owner, { player: PLAYER });
  return house;
}

/** A tree trunk nobody walks through on a node and the one east of it. */
export function trunkAt(sim: Simulation, hx: number, hy: number): void {
  const trunk = sim.world.create();
  sim.world.add(trunk, Position, positionOfNode(hx, hy));
  sim.world.add(trunk, Resource, { goodType: 1, remaining: 1, harvestAtomic: 24 });
  const walk = [
    { dx: 0, dy: 0 },
    { dx: 1, dy: 0 },
  ];
  stampResourceFootprintData(sim.world, trunk, { walk, build: [], work: [] });
}
