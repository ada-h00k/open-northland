import { describe, expect, it } from 'vitest';
import type { Entity } from '../../../src/ecs/world.js';
import { type NodeId, Simulation } from '../../../src/index.js';
import { GoalSweep } from '../../../src/nav/pathfinding/index.js';
import { BreachWalls } from '../../../src/systems/palisades/breach-walls.js';
import { layRoad } from '../../../src/systems/roads/index.js';
import { testContent } from '../../fixtures/content.js';
import { StampedMask } from '../../fixtures/stamped-mask.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

const WIDTH = 24;
const HEIGHT = 40;
const WALL_ROW = 30;
const ROAD_X = 12;
const TICK = 7;
/** Heavy ground, on which a road is worth a way round. */
const HEAVY = 5;
/** Askers enough to pass the limit of searches of their own on this map. */
const ARMY = 40;

describe('the ways a tick`s breakers share', () => {
  it('follow a road laid between two of them', () => {
    const map = { ...grassNodeMap(WIDTH, HEIGHT), roughness: new Array(WIDTH * HEIGHT).fill(HEAVY) };
    const sim = new Simulation({ seed: 1, content: testContent(), map });
    const { terrain } = sim;
    if (terrain === undefined) throw new Error('expected a mapped sim');
    const row = Array.from({ length: WIDTH }, (_, x) => terrain.nodeAt(x, WALL_ROW));
    const mask = new StampedMask(terrain);
    for (const node of row) mask.flip(node);
    const walls = new BreachWalls(terrain, mask, new Map(row.map((node) => [node, 1 as Entity])));
    const goal = terrain.nodeAt(ROAD_X, HEIGHT - 4);
    const start = terrain.nodeAt(2, 4);
    const armyAsks = (): readonly NodeId[] | null => {
      for (let i = 0; i < ARMY; i++)
        walls.routeTowards(terrain.nodeAt(2 + (i % 10), 2), goal, TICK, () => true);
      return walls.routeTowards(start, goal, TICK, () => true);
    };

    const before = armyAsks();
    expect(before).toEqual(new GoalSweep(terrain, goal, walls.opened).routeFrom(start));
    layRoad(
      sim.world,
      terrain,
      Array.from({ length: HEIGHT - 16 }, (_, y) => terrain.nodeAt(ROAD_X, 4 + y)),
    );
    const after = armyAsks();
    expect(after).toEqual(new GoalSweep(terrain, goal, walls.opened).routeFrom(start));
    expect(after).not.toEqual(before);
  });
});
