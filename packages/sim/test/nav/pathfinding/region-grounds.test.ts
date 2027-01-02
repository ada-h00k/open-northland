import { describe, expect, it } from 'vitest';
import { buildTerrainGraph, type NodeId, Rng, type TerrainGraph } from '../../../src/index.js';
import { ClusterRegions } from '../../../src/nav/pathfinding/cluster-regions.js';
import { RegionGrounds } from '../../../src/nav/pathfinding/region-grounds.js';
import { testContent } from '../../fixtures/content.js';
import { StampedMask } from '../../fixtures/stamped-mask.js';

const GRASS = 0;
const WATER = 1;
/** Three clusters a side. */
const SIZE = 48;
const SEED = 7;
const ROUNDS = 8;
const WATER_NODES = 150;
/** From nearly open ground in the first round to ground in many pieces in the last. */
const FLIPS_PER_ROUND = 250;
const PAIRS_PER_ROUND = 300;

function lakeland(rng: Rng): TerrainGraph {
  const typeIds = new Array<number>(SIZE * SIZE).fill(GRASS);
  for (let i = 0; i < WATER_NODES; i++) typeIds[rng.int(typeIds.length)] = WATER;
  return buildTerrainGraph(testContent(), { resolution: 'half-cell', width: SIZE, height: SIZE, typeIds });
}

/** Every open node with the set of nodes walks join it to, found step by step. */
function flood(terrain: TerrainGraph, mask: StampedMask): Map<NodeId, ReadonlySet<NodeId>> {
  const grounds = new Map<NodeId, ReadonlySet<NodeId>>();
  for (let seed = 0 as NodeId; seed < terrain.nodeCount; seed++) {
    if (grounds.has(seed) || !terrain.isWalkable(seed) || mask.has(seed)) continue;
    const ground = new Set([seed]);
    for (const node of ground) {
      grounds.set(node, ground);
      for (const step of terrain.steps(node, mask)) ground.add(step.node);
    }
  }
  return grounds;
}

describe('RegionGrounds', () => {
  it('joins two nodes exactly when a walk does, and a blocked one by the ground beside it', () => {
    const rng = new Rng(SEED);
    const terrain = lakeland(rng);
    const painted = new Uint8Array(terrain.nodeCount);
    const mask = new StampedMask(terrain, painted);
    const regions = new ClusterRegions(terrain, mask);
    const held = new RegionGrounds(regions);
    const randomNode = (): NodeId => terrain.nodeAt(rng.int(SIZE), rng.int(SIZE));
    const answers = { joined: 0, apart: 0, blocked: 0 };
    for (let round = 0; round < ROUNDS; round++) {
      // One lane a round, so that the flips of neither bring the other's in with them.
      for (let i = 0; i < FLIPS_PER_ROUND; i++) {
        const node = randomNode();
        if (round % 2 === 0) {
          mask.flip(node);
        } else {
          painted[node] = painted[node] === 1 ? 0 : 1;
          regions.forget(node);
        }
      }
      const grounds = flood(terrain, mask);
      const sides = (node: NodeId): ReadonlySet<NodeId>[] =>
        (grounds.has(node) ? [node] : terrain.neighbours(node)).flatMap((side) => grounds.get(side) ?? []);
      for (let i = 0; i < PAIRS_PER_ROUND; i++) {
        const from = randomNode();
        const to = randomNode();
        expect(held.at(from)?.nodes).toBe(grounds.get(from)?.size);
        const froms = sides(from);
        const tos = sides(to);
        const walk = froms.some((ground) => tos.includes(ground));
        // A blocked node with no open ground beside it tells nothing.
        expect(held.joins(from, to)).toBe(froms.length === 0 || tos.length === 0 ? null : walk);
        if (!grounds.has(from) || !grounds.has(to)) answers.blocked++;
        answers[walk ? 'joined' : 'apart']++;
      }
    }
    expect(Math.min(...Object.values(answers))).toBeGreaterThan(PAIRS_PER_ROUND);
  });
});
