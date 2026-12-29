import { describe, expect, it } from 'vitest';
import { buildTerrainGraph, type NodeId, Rng, type TerrainGraph } from '../../../src/index.js';
import { GoalSweep } from '../../../src/nav/pathfinding/index.js';
import { testContent } from '../../fixtures/content.js';
import { StampedMask } from '../../fixtures/stamped-mask.js';

const GRASS = 0;
const WIDTH = 24;
const HEIGHT = 20;
const WALL_ROW = 10;
const GAP_X = 4;
const NORTH = { x: 12, y: 2 };
const SOUTH = { x: 12, y: 18 };
const SEED = 5;
/** Resistances a step onto a node is weighed by: the least, and how many above it. */
const LIGHT = 1;
const HEAVY = 5;

function land(roughnessAt: (x: number, y: number) => number = () => LIGHT): TerrainGraph {
  return buildTerrainGraph(testContent(), {
    resolution: 'half-cell',
    width: WIDTH,
    height: HEIGHT,
    typeIds: new Array<number>(WIDTH * HEIGHT).fill(GRASS),
    roughness: Array.from({ length: WIDTH * HEIGHT }, (_, i) =>
      roughnessAt(i % WIDTH, Math.floor(i / WIDTH)),
    ),
  });
}

function at(terrain: TerrainGraph, { x, y }: { x: number; y: number }): NodeId {
  return terrain.nodeAt(x, y);
}

/** Blocks across the whole map on {@link WALL_ROW} but for the `gap` column. */
function wall(terrain: TerrainGraph, gap?: number): StampedMask {
  const mask = new StampedMask(terrain);
  for (let x = 0; x < WIDTH; x++) if (x !== gap) mask.flip(terrain.nodeAt(x, WALL_ROW));
  return mask;
}

/** What a walker pays for `route`: each step's length times the resistance of the node it enters. */
function routeCost(terrain: TerrainGraph, route: readonly NodeId[]): number {
  let cost = 0;
  for (const [i, node] of route.entries()) {
    if (i === 0) continue;
    const step = terrain.steps(route[i - 1] as NodeId).find((s) => s.node === node);
    if (step === undefined) throw new Error('the route skips a node');
    cost += step.cost * terrain.resistanceAt(node);
  }
  return cost;
}

/** The least a walk from each node to `goal` costs, by trying every step until none improves. */
function cheapestCosts(terrain: TerrainGraph, goal: NodeId, mask: StampedMask): number[] {
  const costs = new Array<number>(terrain.nodeCount).fill(Number.POSITIVE_INFINITY);
  costs[goal] = 0;
  for (let improved = true; improved; ) {
    improved = false;
    for (let node = 0 as NodeId; node < terrain.nodeCount; node++) {
      if (mask.has(node)) continue;
      for (const step of terrain.steps(node, mask)) {
        const cost = (costs[step.node] ?? 0) + step.cost * terrain.resistanceAt(step.node);
        if (cost >= (costs[node] ?? 0)) continue;
        costs[node] = cost;
        improved = true;
      }
    }
  }
  return costs;
}

describe('GoalSweep', () => {
  it('leads every start round a wall by its gap, whatever it was asked before', () => {
    const terrain = land();
    const mask = wall(terrain, GAP_X);
    const sweep = new GoalSweep(terrain, at(terrain, SOUTH), mask);
    const starts = [{ x: 20, y: 17 }, NORTH, { x: 0, y: 0 }, NORTH];
    const routes = starts.map((start) => sweep.routeFrom(at(terrain, start)));
    // Eight rows and eight columns to the gap: eight slants cover four of the columns, four steps the rest.
    // The same again from the gap, and the start itself.
    expect(routes[1]?.length).toBe(25);
    expect(routes[1]).toContain(terrain.nodeAt(GAP_X, WALL_ROW));
    expect(routes[3]).toEqual(routes[1]);
    expect(routes[1]).toEqual(new GoalSweep(terrain, at(terrain, SOUTH), mask).routeFrom(at(terrain, NORTH)));
  });

  it('finds the cheapest route over uneven ground', () => {
    const rng = new Rng(SEED);
    const terrain = land(() => LIGHT + rng.int(HEAVY));
    const mask = wall(terrain, GAP_X);
    const goal = at(terrain, SOUTH);
    const sweep = new GoalSweep(terrain, goal, mask);
    const cheapest = cheapestCosts(terrain, goal, mask);
    let reached = 0;
    for (let node = 0 as NodeId; node < terrain.nodeCount; node++) {
      if (mask.has(node)) continue;
      const route = sweep.routeFrom(node) ?? [];
      expect(route.some((step) => mask.has(step))).toBe(false);
      expect(route.length === 0 ? Number.POSITIVE_INFINITY : routeCost(terrain, route)).toBe(cheapest[node]);
      if (route.length > 0) reached++;
    }
    expect(reached).toBe(terrain.nodeCount - WIDTH + 1);
  });

  it('has no route from a start walled off, and lets one on a blocked node step off it', () => {
    const terrain = land();
    const sweep = new GoalSweep(terrain, at(terrain, SOUTH), wall(terrain));
    expect(sweep.routeFrom(at(terrain, NORTH))).toBeNull();
    const onWall = sweep.routeFrom(terrain.nodeAt(SOUTH.x, WALL_ROW));
    expect(onWall?.length).toBe(SOUTH.y - WALL_ROW + 1);
  });
});
