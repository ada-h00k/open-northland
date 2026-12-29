import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { ComputerDifficulty } from '../../../../../src/components/index.js';
import { Simulation, type TerrainMap } from '../../../../../src/index.js';
import { ROADS_SURVEYED_TICKS } from '../../../../../src/systems/ai-shared/military/approach/enemy-roads.js';
import { anchorNodeOf } from '../../../../../src/systems/ai-shared/node-geometry.js';
import { ownedBuildings } from '../../../../../src/systems/ai-shared/seat-roster.js';
import { seatBaseOf } from '../../../../../src/systems/computer-player/base.js';
import { buildReach } from '../../../../../src/systems/computer-player/build-order/ground/reach.js';
import { towerPlan } from '../../../../../src/systems/computer-player/build-order/towers/tower-defence.js';
import {
  type WaysIn,
  waysIn,
} from '../../../../../src/systems/computer-player/build-order/towers/ways-in.js';
import type { MissionScript } from '../../../../../src/systems/missions/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { CENTRE, HOLD_SCRIPT } from '../../../../fixtures/hold-map.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';
import { ctxOf, HQ_TYPE, makeAiSeat, SEAT, VIKING } from '../../support.js';

const MAP_NODES = 200;
const HOME = { x: 40, y: 100 };
/** The fixture tower's reach, in hex nodes. */
const COVER = 20;
const WATER = 1;

interface Point {
  readonly x: number;
  readonly y: number;
}

/** Grass with a wall of water across column `column`, open over the rows of `gaps`. */
function walled(column: number, gaps: readonly (readonly [number, number])[]): TerrainMap {
  const map = grassNodeMap(MAP_NODES, MAP_NODES);
  const typeIds = [...map.typeIds];
  for (let y = 0; y < MAP_NODES; y++) {
    if (gaps.some(([from, to]) => y >= from && y <= to)) continue;
    for (const x of [column, column + 1]) typeIds[y * MAP_NODES + x] = WATER;
  }
  return { ...map, typeIds };
}

/** The seat at `home`, one enemy headquarters per point of `enemies`. */
function settled(
  map: TerrainMap,
  enemies: readonly Point[],
  difficulty: ComputerDifficulty,
  home: Point = HOME,
): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map });
  [home, ...enemies].forEach((at, i) => {
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT + i, tribes: [VIKING] });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      ...at,
      owner: SEAT + i,
    });
  });
  makeAiSeat(sim, SEAT, undefined, difficulty);
  sim.step();
  return sim;
}

/** The ways in on the seat at `home`, one enemy headquarters per point of `enemies`, on a map with `missions`. */
function ways(
  map: TerrainMap,
  enemies: readonly Point[],
  home?: Point,
  missions?: MissionScript,
): WaysIn | null {
  const sim = settled(map, enemies, 'hard', home);
  const surveyed = ctxOf(sim, ROADS_SURVEYED_TICKS);
  const ctx = missions === undefined ? surveyed : { ...surveyed, missions };
  const base = seatBaseOf(sim.world, ctx, SEAT);
  const node = base === null ? null : anchorNodeOf(sim.world, base);
  if (node === null || sim.terrain === undefined) throw new Error('setup: the seat has no base');
  const reach = buildReach(sim.world, ownedBuildings(sim.world, SEAT), node, MAP_NODES);
  return waysIn(sim.world, ctx, sim.terrain, SEAT, node, [node], COVER, reach);
}

describe('ways in', () => {
  it('puts the towers at the gap every enemy has to come through', () => {
    const GAP: readonly [number, number] = [40, 54];
    const COLUMN = 80;
    const found = ways(walled(COLUMN, [GAP]), [
      { x: 170, y: 100 },
      { x: 170, y: 30 },
    ]);
    expect(found?.entries).toHaveLength(1);
    const entry = found?.entries[0];
    // One tower there covers the gap from end to end, off the straight line to either enemy.
    for (const row of GAP)
      expect(hexDistanceBetween(entry?.node.hx ?? 0, entry?.node.hy ?? 0, COLUMN, row)).toBeLessThanOrEqual(
        COVER,
      );
    // Both enemies' danger adds up at the neck they share.
    expect(entry?.weight).toBeGreaterThan(100);
    expect(found?.beyond(COLUMN + 10, 47)).toBe(true);
    expect(found?.beyond(HOME.x - 20, HOME.y)).toBe(false);
  });

  it('counts two about equal gaps as two entries, and a long way round as none', () => {
    const NORTH: readonly [number, number] = [60, 74];
    const SOUTH: readonly [number, number] = [126, 140];
    const both = ways(walled(80, [NORTH, SOUTH]), [{ x: 130, y: 100 }]);
    expect(both?.entries.map((entry) => entry.node.hy < HOME.y).sort()).toEqual([false, true]);
    const FAR_SOUTH: readonly [number, number] = [185, 199];
    const straight = ways(walled(80, [NORTH, FAR_SOUTH]), [{ x: 130, y: 100 }]);
    expect(straight?.entries.every((entry) => entry.node.hy < HOME.y)).toBe(true);
  });

  it('sets the towers of a hard seat, and leaves those of a medium one on the straight line', () => {
    const planned = (difficulty: ComputerDifficulty) => {
      const sim = settled(walled(80, [[60, 74]]), [{ x: 170, y: 100 }], difficulty);
      const coverage = { building: 'tower_01', wants: { village: 1, front: 1 } };
      const ctx = ctxOf(sim, ROADS_SURVEYED_TICKS);
      return towerPlan(sim.world, ctx, SEAT, ownedBuildings(sim.world, SEAT), coverage);
    };
    expect(planned('hard')?.ways?.entries.length).toBeGreaterThan(0);
    expect(planned('medium')?.front.length).toBeGreaterThan(0);
    expect(planned('medium')?.ways).toBeNull();
  });

  it('knows no way in while water parts the seat from its enemy', () => {
    expect(ways(walled(80, []), [{ x: 170, y: 100 }])).toBeNull();
  });

  it('stand toward the enemy of a seat whose own base is the area the map rewards holding', () => {
    const open = grassNodeMap(MAP_NODES, MAP_NODES);
    const enemies = [{ x: 180, y: 150 }];
    const home = { x: CENTRE.hx, y: CENTRE.hy };
    const found = ways(open, enemies, home, HOLD_SCRIPT);
    expect(found?.entries.length).toBeGreaterThan(0);
    expect(found?.entries).toEqual(ways(open, enemies, home)?.entries);
  });
});
